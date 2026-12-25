// Commitments: shared data, the add/edit form, one row, the pop-up reminder and the notification switch.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, Check, Clock, MessageCircle, Phone, Plus, Trash2, Undo2, X, CalendarClock, Building2, Users, ArrowRight } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { addDays, cleanPhone, dayMonth, relDays, todayISO } from '../lib/format.js';
import { KINDS, REMIND, kindOf, time12 } from '../lib/commitments.js';
import { isOpen } from '../lib/crm.js';
import { usePush } from '../lib/push.js';
import { Button, Card, Drawer, Field, Menu, useUi } from './ui.jsx';

const Ctx = createContext(null);
export const useCommitments = () => useContext(Ctx);

/** Open commitments, refreshed every minute and whenever the app comes back to the front. */
export function CommitmentsProvider({ children }) {
  const { user } = useApp();
  const [open, setOpen] = useState([]);
  const [version, setVersion] = useState(0);
  const load = useCallback(() => api.get('/commitments?open=1').then(setOpen).catch(() => {}), []);
  const changed = useCallback(() => { setVersion((v) => v + 1); return load(); }, [load]);
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60000);
    const seen = () => document.visibilityState === 'visible' && load();
    const msg = (e) => { if (typeof e.data?.go === 'string' && e.data.go.startsWith('/calendar')) { go(e.data.go); changed(); } };
    document.addEventListener('visibilitychange', seen);
    navigator.serviceWorker?.addEventListener('message', msg);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); navigator.serviceWorker?.removeEventListener('message', msg); };
  }, [load, changed]);
  const mine = useMemo(() => open.filter((c) => !c.owner_id || c.owner_id === user.id), [open, user.id]);
  const dueCount = mine.filter((c) => c.date <= todayISO()).length;
  const late = mine.some((c) => c.late);
  return <Ctx.Provider value={{ open, mine, dueCount, late, version, changed }}>{children}</Ctx.Provider>;
}

export function useCommitmentActions() {
  const { changed } = useCommitments();
  const { toast } = useUi();
  const act = async (fn, msg) => {
    try { await fn(); if (msg) toast(msg); } catch (e) { toast(e.message, 'error'); }
    await changed();
  };
  return {
    setStatus: (c, status) => act(() => api.post(`/commitments/${c.id}/status`, { status }), { done: 'Done. Commitment kept', open: 'Opened again', cancelled: 'Cancelled' }[status]),
    move: (c, date) => act(() => api.put(`/commitments/${c.id}`, { date }), `Moved to ${dayMonth(date)}`),
    snooze: (c, minutes) => act(() => api.post(`/commitments/${c.id}/snooze`, { minutes })),
  };
}

const whenOf = (c, withDay) => [withDay && relDays(c.date), c.time ? time12(c.time) : !withDay && 'Any time'].filter(Boolean).join(', ');

export function CommitmentRow({ c, onOpen, withDay }) {
  const { setStatus, move } = useCommitmentActions();
  const { lookups } = useApp();
  const k = kindOf(c.kind);
  const t = todayISO();
  const isOpenC = c.status === 'open';
  return (
    <div className={`cm-row ${c.late ? 'late' : ''} ${isOpenC ? '' : 'closed'}`} style={{ '--c': k.color }}>
      <button type="button" className="cm-main" onClick={() => onOpen(c)}>
        <span className="cm-ico"><k.icon /></span>
        <span className="grow">
          <span className="cm-title">{c.title}{c.contact ? <span className="cm-who"> · {c.contact}</span> : null}</span>
          <span className="cm-when">
            {c.late && <span className="tag late">Overdue</span>}
            {c.status === 'done' && <span className="tag new">Done</span>}
            {c.status === 'cancelled' && <span className="tag">Cancelled</span>}
            <span>{whenOf(c, withDay)}</span>
            {c.moved_count > 0 && <span>Moved {c.moved_count}×</span>}
            {lookups.users.length > 1 && c.owner_name && <span>{c.owner_name}</span>}
          </span>
        </span>
      </button>
      <div className="cm-acts">
        {isOpenC && c.call_phone && <a className="btn sm icon" href={`tel:${c.call_phone}`} aria-label={`Call ${c.contact || ''}`} title="Call"><Phone /></a>}
        {isOpenC && c.call_phone && <a className="btn sm icon" href={`https://wa.me/${cleanPhone(c.call_phone)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${c.contact || ''}`} title="WhatsApp"><MessageCircle /></a>}
        {isOpenC && (
          <Menu trigger={(tg) => <Button size="sm" onClick={tg}>Move</Button>}>
            <button type="button" onClick={() => move(c, addDays(t, 1))}><CalendarClock />Tomorrow</button>
            <button type="button" onClick={() => move(c, addDays(t, 2))}><CalendarClock />In 2 days</button>
            <button type="button" onClick={() => move(c, addDays(t, 7))}><CalendarClock />Next week</button>
            <hr />
            <button type="button" onClick={() => onOpen(c)}><Clock />Another date or time</button>
          </Menu>
        )}
        {isOpenC ? <Button size="sm" variant="primary" icon={Check} onClick={() => setStatus(c, 'done')}>Done</Button>
          : <Button size="sm" icon={Undo2} onClick={() => setStatus(c, 'open')}>Reopen</Button>}
      </div>
    </div>
  );
}

/** Client or lead by typing a few letters; any other name is kept as typed. */
function WhoField({ value, onChange }) {
  const { lookups } = useApp();
  const { data: leads } = useFetch('/leads');
  const [focus, setFocus] = useState(false);
  const linked = value.client_id || value.lead_id;
  const hits = useMemo(() => {
    const s = (value.contact || '').trim().toLowerCase();
    if (linked) return [];
    const has = (...x) => !s || x.filter(Boolean).join(' ').toLowerCase().includes(s);
    return [
      ...lookups.clients.filter((c) => has(c.name, c.contact_person, c.phone)).slice(0, 6).map((c) => ({ key: `c${c.id}`, icon: Building2, name: c.name, sub: 'Client', set: { client_id: c.id, lead_id: null, contact: c.name } })),
      ...(leads || []).filter((l) => isOpen(l) && has(l.name, l.company, l.phone)).slice(0, 8).map((l) => ({ key: `l${l.id}`, icon: Users, name: l.company || l.name, sub: l.company ? l.name : 'Lead', set: { lead_id: l.id, client_id: null, contact: l.company || l.name } })),
    ];
  }, [value.contact, linked, lookups.clients, leads]);
  return (
    <div className="rel">
      <input className="input" value={value.contact || ''} placeholder="Type a client, lead or any name" autoComplete="off"
        onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
        onChange={(e) => onChange({ contact: e.target.value, client_id: null, lead_id: null })} />
      {linked && <span className="cm-linked">{value.client_id ? 'Client' : 'Lead'}</span>}
      {focus && hits.length > 0 && (
        <div className="search-results">
          {hits.map((h) => (
            <div key={h.key} className="search-hit" onMouseDown={(e) => { e.preventDefault(); onChange(h.set); setFocus(false); document.activeElement?.blur(); }}>
              <h.icon size={16} color="#5B636B" /><span className="ellipsis">{h.name}</span><small className="ellipsis">{h.sub}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CommitmentForm({ initial, onClose }) {
  const { user, lookups } = useApp();
  const { toast, confirm } = useUi();
  const { changed } = useCommitments();
  const { setStatus } = useCommitmentActions();
  const editing = !!initial.id;
  const [v, setV] = useState(() => ({ kind: 'demo', title: '', contact: '', phone: '', client_id: null, lead_id: null, project_id: null, date: todayISO(), time: '', remind_before: 60, owner_id: user.id, notes: '', ...initial }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (p) => setV((s) => ({ ...s, ...p }));
  const t = todayISO();
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      const body = Object.fromEntries(['kind', 'title', 'contact', 'phone', 'client_id', 'lead_id', 'project_id', 'date', 'time', 'remind_before', 'owner_id', 'notes'].map((k) => [k, v[k]]));
      if (editing) await api.put(`/commitments/${initial.id}`, body); else await api.post('/commitments', body);
      toast(editing ? 'Changes saved' : `Added for ${relDays(v.date).toLowerCase()}`);
      await changed();
      onClose();
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this commitment?', message: 'This cannot be undone. If it is finished, mark it done instead.', confirmLabel: 'Delete', danger: true }))) return;
    try { await api.del(`/commitments/${initial.id}`); toast('Deleted'); await changed(); onClose(); } catch (err) { toast(err.message, 'error'); }
  };
  const close = async (status) => { await setStatus(initial, status); onClose(); };
  return (
    <Drawer title={editing ? 'Commitment' : 'Add commitment'} onClose={onClose}
      footer={<>
        {editing && <Button variant="danger" icon={Trash2} className="left" onClick={remove}>Delete</Button>}
        {editing && initial.status === 'open' && <Button onClick={() => close('cancelled')}>Not needed</Button>}
        {editing && initial.status === 'open' && <Button icon={Check} onClick={() => close('done')}>Done</Button>}
        {editing && initial.status !== 'open' && <Button icon={Undo2} onClick={() => close('open')}>Reopen</Button>}
        {!editing && <Button onClick={onClose}>Cancel</Button>}
        <Button variant="primary" type="submit" form="commitment-form" loading={saving}>{editing ? 'Save' : 'Add'}</Button>
      </>}>
      <form id="commitment-form" className="form-grid" onSubmit={submit}>
        {error && <div className="alert error full">{error}</div>}
        <Field label="What did you promise?" className="full">
          <div className="cm-kinds">
            {KINDS.map((k) => (
              <button key={k.id} type="button" aria-pressed={v.kind === k.id} className={`choice ${v.kind === k.id ? 'on' : ''}`} style={{ '--c': k.color }} onClick={() => set({ kind: k.id })}><k.icon />{k.name}</button>
            ))}
          </div>
        </Field>
        <Field label="Client or lead" className={v.contact && !v.client_id && !v.lead_id ? '' : 'full'}><WhoField value={v} onChange={set} /></Field>
        {v.contact && !v.client_id && !v.lead_id && <Field label="Phone"><input className="input" type="tel" value={v.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>}
        <Field label="Details" required={v.kind === 'other'} className="full">
          <input className="input" value={v.title} onChange={(e) => set({ title: e.target.value })} required={v.kind === 'other'} maxLength={200} placeholder={v.kind === 'other' ? 'e.g. Share logo options' : `e.g. ${kindOf(v.kind).name} for billing software`} />
        </Field>
        <Field label="Date" required>
          <input className="input" type="date" required value={v.date} onChange={(e) => set({ date: e.target.value })} />
          <div className="row wrap" style={{ gap: 6 }}>{[['Today', 0], ['Tomorrow', 1], ['Next week', 7]].map(([l, n]) => <button key={l} type="button" className="chip-btn" onClick={() => set({ date: addDays(t, n) })}>{l}</button>)}</div>
        </Field>
        <Field label="Time" hint={v.time ? '' : 'Leave empty if any time that day is fine.'}><input className="input" type="time" value={v.time || ''} onChange={(e) => set({ time: e.target.value })} /></Field>
        <Field label="Remind me">
          <select className="select" value={v.time || v.remind_before === 1440 ? v.remind_before : 0} onChange={(e) => set({ remind_before: Number(e.target.value) })}>
            {(v.time ? REMIND : [[0, 'That morning'], [1440, 'The day before too']]).map(([m, l]) => <option key={m} value={m}>{l}</option>)}
          </select>
        </Field>
        <Field label="Who will do it">
          <select className="select" value={v.owner_id || ''} onChange={(e) => set({ owner_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Anyone</option>
            {lookups.users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === user.id ? ' (me)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Notes" className="full"><textarea className="textarea" value={v.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
        {(v.client_id || v.lead_id) && editing && (
          <div className="full"><Button size="sm" onClick={() => go(v.client_id ? `/clients/${v.client_id}` : `/leads?open=${v.lead_id}`)}>Open {v.client_id ? 'client' : 'lead'} <ArrowRight /></Button></div>
        )}
      </form>
    </Drawer>
  );
}

/** Asks once to switch notifications on; afterwards it is a small line with the state. */
export function NotifyBar() {
  const { state, enable, disable } = usePush();
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    setBusy(true);
    try { await enable(); toast('Reminders are on for this device'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  if (!state || state === 'none') return null;
  if (state === 'on') return <div className="cm-notify on"><BellRing /><span className="grow">Reminders are on for this device</span><button type="button" onClick={disable}>Turn off</button></div>;
  return (
    <div className="cm-notify">
      <Bell />
      <span className="grow">{state === 'blocked' ? 'Notifications are blocked. Allow them for this site in your browser settings to get reminders.'
        : state === 'install' ? 'To get reminders on iPhone, first add the ERP to your Home Screen from the Share menu.'
          : 'Get reminders on this device, even when the ERP is closed.'}</span>
      {state === 'off' && <Button size="sm" variant="primary" loading={busy} onClick={turnOn}>Turn on</Button>}
    </div>
  );
}

const HIDE = 'ws.commitments.hidden';
const readHidden = () => { try { return JSON.parse(localStorage.getItem(HIDE)) || {}; } catch { return {}; } };

/** Stays on screen, on every page, until the commitment is done, moved or put off. */
export function ReminderPopup({ onOpen }) {
  const { mine } = useCommitments();
  const { setStatus } = useCommitmentActions();
  const [hidden, setHidden] = useState(readHidden);
  const now = Date.now();
  const list = mine.filter((c) => c.remind_now && !(hidden[`${c.id}@${c.date} ${c.time}`] > now));
  if (!list.length) return null;
  const c = list[0];
  const k = kindOf(c.kind);
  const later = () => {
    const next = Object.fromEntries(Object.entries({ ...readHidden(), [`${c.id}@${c.date} ${c.time}`]: now + 15 * 60000 }).filter(([, until]) => until > now));
    localStorage.setItem(HIDE, JSON.stringify(next));
    setHidden(next);
  };
  return (
    <div className="cm-popup" role="alert" style={{ '--c': k.color }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <span className="cm-ico"><k.icon /></span>
        <div className="grow">
          <div className="cm-pop-when">{c.late ? `Was due at ${time12(c.time)}` : `Today at ${time12(c.time)}`}{list.length > 1 ? ` · ${list.length - 1} more` : ''}</div>
          <div className="strong">{c.title}</div>
          {c.contact && <div className="small muted">{c.contact}</div>}
        </div>
        <button type="button" className="cm-x" onClick={later} aria-label="Remind me in 15 minutes"><X size={16} /></button>
      </div>
      <div className="row mt8" style={{ gap: 6 }}>
        {c.call_phone && <a className="btn sm icon" href={`tel:${c.call_phone}`} aria-label="Call"><Phone /></a>}
        <Button size="sm" onClick={later}>In 15 min</Button>
        <Button size="sm" onClick={() => onOpen(c)}>Open</Button>
        <Button size="sm" variant="primary" icon={Check} onClick={() => setStatus(c, 'done')}>Done</Button>
      </div>
    </div>
  );
}

/** Dashboard: what is overdue, today and in the next three days. */
export function CommitmentsCard() {
  const { mine } = useCommitments();
  const limit = addDays(todayISO(), 3);
  const list = mine.filter((c) => c.date <= limit).slice(0, 6);
  const open = (c) => go(`/calendar?open=${c.id}`);
  return (
    <Card className="mb16" title="Commitments to clients" sub={list.length ? 'Overdue, today and the next 3 days' : 'Nothing due in the next 3 days'} pad={false}
      actions={<><Button size="sm" icon={Plus} onClick={() => go('/calendar?new=1')}>Add</Button><Button size="sm" variant="ghost" className="hide-sm" onClick={() => go('/calendar')}>Calendar <ArrowRight size={14} /></Button></>}>
      <div className="cm-list wide mt8">{list.map((c) => <CommitmentRow key={c.id} c={c} onOpen={open} withDay />)}</div>
    </Card>
  );
}
