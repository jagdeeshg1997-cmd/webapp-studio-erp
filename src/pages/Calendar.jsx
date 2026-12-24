import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, List, Phone, Plus, PhoneCall } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { addDays, longDate, relDays, todayISO } from '../lib/format.js';
import { byTime, kindOf, time12 } from '../lib/commitments.js';
import { isOpen } from '../lib/crm.js';
import { Button, Card, Empty, Loading, Segmented, Tabs } from '../components/ui.jsx';
import { CommitmentForm, CommitmentRow, NotifyBar, useCommitments } from '../components/Commitments.jsx';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
function monthDays(ym) {
  const start = `${ym}-01`;
  const lead = (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7;
  const [y, m] = ym.split('-').map(Number);
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((lead + len) / 7) * 7 }, (_, i) => addDays(start, i - lead));
}

export default function Calendar({ query }) {
  const { user, lookups } = useApp();
  const { changed, version } = useCommitments();
  const { data } = useFetch('/commitments', [version]);
  const { data: leads } = useFetch('/leads');
  const t = todayISO();
  const [view, setView] = useState(() => localStorage.getItem('ws.calendar.view') || 'month');
  const [month, setMonth] = useState(t.slice(0, 7));
  const [day, setDay] = useState(t);
  const [who, setWho] = useState('all');
  const [tab, setTab] = useState('open');
  const [form, setForm] = useState(null);

  // Links such as "?new=1&lead=5" or "?open=12" (from a notification) open the form.
  const handled = useRef(null);
  useEffect(() => {
    if (handled.current === query) return;
    if (query.new) {
      const lead = query.lead && (leads || []).find((l) => l.id === Number(query.lead));
      const client = query.client && lookups.clients.find((c) => c.id === Number(query.client));
      if (query.lead && !leads) return;
      setForm({ ...(lead ? { lead_id: lead.id, contact: lead.company || lead.name } : {}), ...(client ? { client_id: client.id, contact: client.name } : {}) });
    } else if (query.open && data) {
      const c = data.find((x) => x.id === Number(query.open));
      if (c) { setForm(c); setDay(c.date); setMonth(c.date.slice(0, 7)); }
    } else return;
    handled.current = query;
    window.history.replaceState(null, '', '#/calendar');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, data, leads]);

  const list = useMemo(() => (data || []).filter((c) => who === 'all' || (who === 'me' ? !c.owner_id || c.owner_id === user.id : String(c.owner_id) === who)).sort(byTime), [data, who, user.id]);
  // A lead's own follow-up date shows too, unless a commitment for that lead already sits on the same day.
  const follow = useMemo(() => (leads || []).filter((l) => isOpen(l) && l.follow_up_date && (who === 'all' || (who === 'me' ? l.owner_id === user.id : String(l.owner_id) === who))
    && !list.some((c) => c.status === 'open' && c.lead_id === l.id && c.date === l.follow_up_date)), [leads, list, who, user.id]);
  const byDay = useMemo(() => {
    const m = {};
    const at = (d) => (m[d] ||= { items: [], leads: [] });
    list.filter((c) => c.status !== 'cancelled').forEach((c) => at(c.date).items.push(c));
    Object.values(m).forEach((x) => x.items.sort((a, b) => (a.status === 'done') - (b.status === 'done') || byTime(a, b)));
    follow.forEach((l) => at(l.follow_up_date).leads.push(l));
    return m;
  }, [list, follow]);

  if (!data || !leads) return <Loading />;
  const open = list.filter((c) => c.status === 'open');
  const overdue = open.filter((c) => c.late && c.date !== day);
  const next = open.filter((c) => !c.late && c.date !== day && c.date >= t && c.date <= addDays(t, 7));
  const todayN = open.filter((c) => c.date === t && !c.late).length;
  const lateN = open.filter((c) => c.late).length;
  const sel = byDay[day] || { items: [], leads: [] };
  const changeView = (v) => { setView(v); localStorage.setItem('ws.calendar.view', v); };
  const pick = (d) => { setDay(d); if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7)); };
  const goToday = () => { setDay(t); setMonth(t.slice(0, 7)); };
  const add = () => setForm({ date: view === 'month' && day >= t ? day : t });
  const listRows = tab === 'open' ? open : list.filter((c) => c.status !== 'open').sort((a, b) => String(b.closed_at).localeCompare(String(a.closed_at)));

  return (
    <>
      <div className="page-head">
        <div><h1>Calendar</h1><p>{todayN} due today{lateN ? <> · <span className="overdue">{lateN} overdue</span></> : ''}</p></div>
        <div className="page-actions">
          <Segmented value={view} onChange={changeView} items={[{ value: 'month', label: 'Month', icon: CalendarDays }, { value: 'list', label: 'List', icon: List }]} />
          <Button variant="primary" icon={Plus} onClick={add}>Add commitment</Button>
        </div>
      </div>
      <NotifyBar />

      {view === 'month' ? (
        <div className="cal-layout">
          <Card pad={false}>
            <div className="cal-bar">
              <Button size="sm" icon={ChevronLeft} aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} />
              <h2>{new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2>
              <Button size="sm" icon={ChevronRight} aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} />
              <Button size="sm" onClick={goToday}>Today</Button>
              <WhoSelect who={who} setWho={setWho} user={user} users={lookups.users} />
            </div>
            <div className="cal-grid cal-dow">{DOW.map((d) => <div key={d}>{d}</div>)}</div>
            <div className="cal-grid">
              {monthDays(month).map((d) => {
                const x = byDay[d] || { items: [], leads: [] };
                const n = x.items.length + x.leads.length;
                const max = n > 3 ? 2 : 3;
                const chips = [...x.items.map((c) => ({ c })), ...x.leads.map((l) => ({ l }))];
                return (
                  <div key={d} role="button" tabIndex={0} aria-pressed={d === day} aria-label={`${longDate(d)}, ${n} item${n === 1 ? '' : 's'}`}
                    className={`cal-day ${d.slice(0, 7) !== month ? 'out' : ''} ${d === t ? 'today' : ''} ${d === day ? 'sel' : ''}`}
                    onClick={() => pick(d)} onDoubleClick={() => setForm({ date: d })} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(d); } }}>
                    <span className="cal-num">{Number(d.slice(8))}</span>
                    <div className="cal-chips">
                      {chips.slice(0, max).map(({ c, l }) => (c
                        ? <button key={`c${c.id}`} type="button" className={`cal-chip ${c.late ? 'late' : ''} ${c.status === 'done' ? 'done' : ''}`} style={{ '--c': kindOf(c.kind).color }} title={`${c.title}${c.contact ? ` · ${c.contact}` : ''}`} onClick={(e) => { e.stopPropagation(); setDay(d); setForm(c); }}>
                          {c.time && <b>{time12(c.time).replace(':00', '')}</b>}{c.contact || c.title}</button>
                        : <button key={`l${l.id}`} type="button" className="cal-chip lead" title={`Lead follow-up · ${l.company || l.name}`} onClick={(e) => { e.stopPropagation(); go(`/leads?open=${l.id}`); }}><PhoneCall />{l.company || l.name}</button>))}
                      {n > max && <span className="cal-more">+{n - max} more</span>}
                    </div>
                    {n > 0 && <span className="cal-dots">{chips.slice(0, 4).map(({ c, l }) => <i key={c ? `c${c.id}` : `l${l.id}`} style={{ background: c ? (c.late ? 'var(--red)' : c.status === 'done' ? '#CBD3DC' : kindOf(c.kind).color) : '#94A3B8' }} />)}</span>}
                  </div>
                );
              })}
            </div>
          </Card>

          <div className="cal-side">
            <Card pad={false} title={relDays(day)} sub={longDate(day)} actions={<Button size="sm" icon={Plus} onClick={() => setForm({ date: day })}>Add</Button>}>
              <div className="cm-list mt8">
                {sel.items.map((c) => <CommitmentRow key={c.id} c={c} onOpen={setForm} />)}
                {sel.leads.map((l) => <LeadRow key={l.id} l={l} />)}
                {!sel.items.length && !sel.leads.length && <div className="cm-none">Nothing planned.</div>}
              </div>
            </Card>
            {overdue.length > 0 && <Card pad={false} title={`Overdue (${overdue.length})`} className="cal-late"><div className="cm-list mt8">{overdue.map((c) => <CommitmentRow key={c.id} c={c} onOpen={setForm} withDay />)}</div></Card>}
            {next.length > 0 && <Card pad={false} title="Next 7 days"><div className="cm-list mt8">{next.map((c) => <CommitmentRow key={c.id} c={c} onOpen={setForm} withDay />)}</div></Card>}
          </div>
        </div>
      ) : (
        <Card pad={false}>
          <div className="toolbar">
            <Tabs value={tab} onChange={setTab} items={[{ value: 'open', label: 'Open', count: open.length }, { value: 'closed', label: 'Done and cancelled', count: list.length - open.length }]} />
            <WhoSelect who={who} setWho={setWho} user={user} users={lookups.users} />
          </div>
          <div className="cm-list wide">{listRows.map((c) => <CommitmentRow key={c.id} c={c} onOpen={setForm} withDay />)}</div>
          {listRows.length === 0 && <Empty icon={CalendarDays} title={tab === 'open' ? 'No open commitments' : 'Nothing here yet'}>{tab === 'open' ? 'Add a demo, a call back or anything you promised a client.' : ''}</Empty>}
        </Card>
      )}
      {form && <CommitmentForm key={form.id || 'new'} initial={form} onClose={() => { setForm(null); changed(); }} />}
    </>
  );
}

function WhoSelect({ who, setWho, user, users }) {
  if (users.length < 2) return null;
  return (
    <select className="select cal-who" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Whose commitments">
      <option value="all">Everyone</option>
      <option value="me">Mine</option>
      {users.filter((u) => u.id !== user.id).map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
    </select>
  );
}

function LeadRow({ l }) {
  return (
    <div className={`cm-row ${l.follow_up_date < todayISO() ? 'late' : ''}`} style={{ '--c': '#64748B' }}>
      <button type="button" className="cm-main" onClick={() => go(`/leads?open=${l.id}`)}>
        <span className="cm-ico"><PhoneCall /></span>
        <span className="grow"><span className="cm-title">Lead follow-up<span className="cm-who"> · {l.company || l.name}</span></span>
          <span className="cm-when">{l.follow_up_date < todayISO() && <span className="tag late">Overdue</span>}<span>{l.follow_up_time ? time12(l.follow_up_time) : 'Any time'}</span></span></span>
      </button>
      <div className="cm-acts">{l.phone && <a className="btn sm icon" href={`tel:${l.phone}`} aria-label={`Call ${l.name}`}><Phone /></a>}<Button size="sm" onClick={() => go(`/leads?open=${l.id}`)}>Open lead</Button></div>
    </div>
  );
}
