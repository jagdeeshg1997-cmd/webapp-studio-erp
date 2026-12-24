// Shared CRM pieces: lead card, call logging, lost reason, and the lead detail drawer.
import { useMemo, useState } from 'react';
import { Phone, Calendar, MessageCircle, Mail, UserCheck, FileText, Pencil, StickyNote, PhoneCall, Check, ChevronDown, ChevronUp, Flame, ArrowRightLeft, Globe, FileSpreadsheet, Bot, Upload, UserPlus, FolderKanban, CalendarPlus } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, shortDate, relDays, todayISO, addDays, cleanPhone, initials, fillTemplate } from '../lib/format.js';
import { Button, Badge, Drawer, Modal, Field, useUi } from './ui.jsx';
import { CustomFieldValues } from './FormDrawer.jsx';
import { STAGES, stageOf, isOpen, boardStage, OUTCOMES, outcomeName, PRIORITIES, LOST_REASONS, CHANNELS } from '../lib/crm.js';

export const CHANNEL_ICONS = { website: Globe, sheet: FileSpreadsheet, import: Upload, api: Bot };

export function StageBadge({ status }) {
  const s = stageOf(status);
  return <span className="stage-badge" style={{ '--c': s.color }}><i />{s.name}</span>;
}

export function PriorityDot({ p }) {
  const x = PRIORITIES.find((q) => q.id === p) || PRIORITIES[1];
  return <span className="prio" title={`${x.name} lead`} style={{ '--c': x.color }}>{p === 'hot' ? <Flame size={12} /> : <i />}{x.name}</span>;
}

export function OwnerChip({ name }) {
  if (!name) return <span className="owner-chip none" title="Not assigned"><UserPlus size={12} /></span>;
  return <span className="owner-chip" title={`Follow-up by ${name}`}>{initials(name)}</span>;
}

export function followLabel(l) {
  if (!l.follow_up_date || !isOpen(l)) return null;
  const late = l.follow_up_date < todayISO();
  const isToday = l.follow_up_date === todayISO();
  return { late, isToday, text: `${relDays(l.follow_up_date)}${l.follow_up_time ? ` · ${l.follow_up_time}` : ''}` };
}

export function LeadCard({ lead, onOpen, drag, showStage }) {
  const f = followLabel(lead);
  const ChannelIcon = CHANNEL_ICONS[lead.channel];
  return (
    <div className={`kcard lead-card prio-${lead.priority || 'warm'}`} {...(drag ? drag(lead) : {})} onClick={() => onOpen(lead)} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(lead)}>
      <div className="row" style={{ gap: 6, alignItems: 'flex-start' }}>
        <h4 className="ellipsis grow">{lead.company || lead.name}</h4>
        <OwnerChip name={lead.owner_name} />
      </div>
      <div className="small muted ellipsis">{[lead.company ? lead.name : lead.city, lead.phone].filter(Boolean).join(' · ') || lead.email}</div>
      {lead.service_interest && <div className="small mt8 ellipsis" style={{ color: 'var(--ink)' }}>{lead.service_interest}</div>}
      <div className="meta">
        {showStage && <StageBadge status={boardStage(lead)} />}
        {lead.value > 0 && <span className="strong" style={{ fontSize: 12.5, color: 'var(--ink)' }}>{money(lead.value)}</span>}
        {lead.priority === 'hot' && <PriorityDot p="hot" />}
        {ChannelIcon && <span className="chip" title={CHANNELS[lead.channel]}><ChannelIcon size={12} />{CHANNELS[lead.channel]}</span>}
        {!ChannelIcon && lead.source_name && <span className="chip"><i style={{ background: lead.source_color }} />{lead.source_name}</span>}
        {f && <span className={f.late ? 'overdue' : f.isToday ? 'due-today' : ''} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Calendar />{f.text}</span>}
        {lead.status === 'lost' && lead.lost_reason && <span className="small">{lead.lost_reason}</span>}
      </div>
      {lead.last_call_outcome && isOpen(lead) && (
        <div className="tiny muted mt8 row" style={{ gap: 4 }}><PhoneCall size={11} />{outcomeName(lead.last_call_outcome)} · {lead.call_attempts} call{lead.call_attempts === 1 ? '' : 's'}</div>
      )}
    </div>
  );
}

/** Asks why a lead was lost, then moves it. */
export function LostModal({ lead, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useUi();
  const save = async () => {
    setBusy(true);
    try {
      await api.post(`/leads/${lead.id}/stage`, { status: 'lost', lost_reason: reason === 'Other' ? other || 'Other' : reason });
      toast(`${lead.company || lead.name} marked lost`);
      onDone();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal title="Why was this lead lost?" sub={lead.company || lead.name} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!reason} loading={busy} onClick={save}>Mark as lost</Button></>}>
      <div className="choice-grid">
        {LOST_REASONS.map((r) => <button key={r} type="button" className={`choice ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{r}</button>)}
      </div>
      {reason === 'Other' && <input className="input mt16" autoFocus value={other} onChange={(e) => setOther(e.target.value)} placeholder="Reason" />}
    </Modal>
  );
}

/** Log a tele-call: outcome, notes, next follow-up, stage. */
export function CallLogModal({ lead, onClose, onDone }) {
  const { user, settings } = useApp();
  const { toast } = useUi();
  const [outcome, setOutcome] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState(lead.status);
  const [priority, setPriority] = useState(lead.priority || 'warm');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [lostReason, setLostReason] = useState('');
  const [showScript, setShowScript] = useState(false);
  const [busy, setBusy] = useState(false);
  const closing = outcome === 'not_interested' || outcome === 'wrong_number';
  const pickOutcome = (o) => {
    setOutcome(o);
    if (!date) setDate(addDays(todayISO(), o === 'no_answer' || o === 'unreachable' ? 1 : o === 'callback' ? 1 : 2));
    if (lead.status === 'new' && ['interested', 'callback', 'meeting'].includes(o)) setStatus(o === 'meeting' ? 'discovery' : 'contacted');
  };
  const script = useMemo(() => fillTemplate(settings?.crm?.call_script || '', {
    name: lead.name, company: lead.company || lead.name, interest: lead.service_interest || 'a website / app', me: user.name.split(' ')[0],
  }), [settings, lead, user]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/leads/${lead.id}/call`, { outcome, notes, status, priority, follow_up_date: closing ? null : date, follow_up_time: closing ? null : time, lost_reason: lostReason || undefined });
      toast(r.status === 'lost' ? 'Call logged. Lead closed as lost.' : 'Call logged');
      onDone();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const quick = [['Tomorrow', 1], ['In 2 days', 2], ['Next week', 7]];
  return (
    <Modal title="Log call" sub={`${lead.company || lead.name}${lead.phone ? ` · ${lead.phone}` : ''}`} onClose={onClose} wide
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!outcome} loading={busy} onClick={save}>Save call</Button></>}>
      <div className="stack">
        {script && (
          <div className="script-box">
            <button type="button" className="row small strong" style={{ gap: 6, width: '100%' }} onClick={() => setShowScript(!showScript)}>
              <FileText size={14} />Call script{showScript ? <ChevronUp size={14} className="ml-auto" /> : <ChevronDown size={14} className="ml-auto" />}
            </button>
            {showScript && <div className="small mt8" style={{ whiteSpace: 'pre-wrap' }}>{script}</div>}
          </div>
        )}
        <div>
          <div className="small muted mb8">How did the call go?</div>
          <div className="choice-grid">
            {OUTCOMES.map((o) => <button key={o.id} type="button" className={`choice tone-${o.tone} ${outcome === o.id ? 'on' : ''}`} onClick={() => pickOutcome(o.id)}><span className="tiny muted">{o.group}</span>{o.name}</button>)}
          </div>
        </div>
        {closing && (
          <Field label="Reason (optional)">
            <select className="select" value={lostReason} onChange={(e) => setLostReason(e.target.value)}>
              <option value="">{outcomeName(outcome)}</option>
              {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
        )}
        <Field label="Notes"><textarea className="textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did they say? Requirement, budget, decision maker, best time to call…" /></Field>
        {!closing && (
          <div className="form-grid">
            <Field label="Next follow-up">
              <div className="row" style={{ gap: 6 }}>
                <input className="input grow" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                <input className="input" style={{ width: 112 }} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
              <div className="row wrap mt8" style={{ gap: 6 }}>{quick.map(([t, n]) => <button key={t} type="button" className="chip-btn" onClick={() => setDate(addDays(todayISO(), n))}>{t}</button>)}</div>
            </Field>
            <Field label="Stage">
              <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
                {STAGES.filter((s) => s.id !== 'lost').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Lead temperature" className="full">
              <div className="choice-row">
                {PRIORITIES.map((p) => <button key={p.id} type="button" className={`choice ${priority === p.id ? 'on' : ''}`} style={{ '--c': p.color }} onClick={() => setPriority(p.id)}>{p.name}</button>)}
              </div>
            </Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function LeadDetail({ lead, onClose, onEdit, onChanged }) {
  const { toast } = useUi();
  const { refresh, lookups } = useApp();
  const { data: acts, reload } = useFetch(`/leads/${lead.id}/activities`);
  const [note, setNote] = useState('');
  const [logging, setLogging] = useState(false);
  const [losing, setLosing] = useState(false);
  const team = (lookups?.users || []);
  const changed = () => { reload(); onChanged(); };
  const add = async () => {
    if (!note.trim()) return;
    await api.post(`/leads/${lead.id}/activities`, { kind: 'note', body: note });
    setNote('');
    changed();
  };
  const convert = async (won) => {
    const r = await api.post(`/leads/${lead.id}/convert`, { won });
    if (won) toast(r.project_id ? 'Won. Client added and project opened' : 'Converted to client');
    await refresh();
    changed();
    return r.client_id;
  };
  const quote = async () => {
    const clientId = lead.client_id || (await convert(false));
    go(`/doc/new?type=quotation&client=${clientId}&lead=${lead.id}`);
  };
  const setStage = async (status) => {
    if (status === cur) return;
    if (status === 'lost') return setLosing(true);
    try { const r = await api.post(`/leads/${lead.id}/stage`, { status }); if (r.project_id) toast('Won. Project opened in Projects'); changed(); } catch (e) { toast(e.message, 'error'); }
  };
  const assign = async (owner_id) => {
    try { await api.post(`/leads/${lead.id}/assign`, { owner_id: owner_id ? Number(owner_id) : null }); toast(owner_id ? 'Assigned for follow-up' : 'Unassigned'); changed(); } catch (e) { toast(e.message, 'error'); }
  };
  const setPriority = async (priority) => { await api.put(`/leads/${lead.id}`, { priority }); onChanged(); };
  const ICONS = { note: StickyNote, call: PhoneCall, status: ArrowRightLeft, meeting: Calendar, assign: UserCheck };
  const cur = boardStage(lead);
  const idx = STAGES.findIndex((s) => s.id === cur);
  const f = followLabel(lead);

  return (
    <Drawer title={lead.company || lead.name} sub={lead.company ? lead.name : lead.city} onClose={onClose} wide
      footer={<>
        <Button icon={Pencil} className="left" onClick={onEdit}>Edit</Button>
        {lead.client_id ? <Button icon={UserCheck} onClick={() => go(`/clients/${lead.client_id}`)}>Open client</Button>
          : lead.status !== 'lost' && <Button icon={UserCheck} onClick={() => convert(true)}>Mark won</Button>}
        {lead.project_id ? <Button variant="primary" icon={FolderKanban} onClick={() => go(`/projects/${lead.project_id}`)}>Open project</Button>
          : <Button variant="primary" icon={FileText} onClick={quote}>Create quotation</Button>}
      </>}>
      <div className="stack">
        <div className="row wrap" style={{ gap: 8 }}>
          {lead.phone && <a className="btn sm" href={`tel:${lead.phone}`} onClick={() => setTimeout(() => setLogging(true), 600)}><Phone />Call</a>}
          {lead.phone && <a className="btn sm wa" href={`https://wa.me/${cleanPhone(lead.phone)}`} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp</a>}
          {lead.email && <a className="btn sm" href={`mailto:${lead.email}`}><Mail />Email</a>}
          <Button size="sm" variant="primary" icon={PhoneCall} onClick={() => setLogging(true)}>Log call</Button>
          <Button size="sm" icon={CalendarPlus} onClick={() => go(`/calendar?new=1&lead=${lead.id}`)}>Commitment</Button>
        </div>

        <div>
          <div className="small muted mb8">Stage <span className="tiny">· tap to move</span></div>
          <div className="stepper-pills">
            {STAGES.map((s, i) => {
              const done = lead.status !== 'lost' && i < idx;
              const on = s.id === cur;
              return (
                <button key={s.id} type="button" title={s.hint} className={`spill ${on ? 'on' : ''} ${done ? 'done' : ''} ${s.id === 'lost' ? 'lost' : ''}`} style={{ '--c': s.color }} onClick={() => setStage(s.id)}>
                  {done && <Check size={12} />}{s.name}
                </button>
              );
            })}
          </div>
          {stageOf(cur).hint && <div className="tiny muted mt8">{stageOf(cur).hint}</div>}
        </div>

        <div className="form-grid">
          <Field label="Follow-up by">
            <select className="select" value={lead.owner_id || ''} onChange={(e) => assign(e.target.value)}>
              <option value="">Not assigned</option>
              {team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Lead temperature">
            <div className="choice-row">
              {PRIORITIES.map((p) => <button key={p.id} type="button" className={`choice ${(lead.priority || 'warm') === p.id ? 'on' : ''}`} style={{ '--c': p.color }} onClick={() => setPriority(p.id)}>{p.name}</button>)}
            </div>
          </Field>
        </div>

        <div className="grid g2 info-grid">
          {[['Interested in', lead.service_interest], ['Expected value', money(lead.value)],
            ['Next follow-up', f ? `${shortDate(lead.follow_up_date)} (${f.text})` : '—'], ['Calls made', lead.call_attempts ? `${lead.call_attempts} · last: ${outcomeName(lead.last_call_outcome)}` : 'None yet'],
            ['Phone', lead.phone], ['Email', lead.email], ['City', lead.city],
            ['Type', lead.lead_type === 'prospect' ? 'New lead' : 'Enquiry'],
            ['Came from', [CHANNELS[lead.channel], lead.source_name].filter(Boolean).join(' · ')],
            ...(lead.status === 'lost' ? [['Lost because', lead.lost_reason]] : []),
            ['Added', shortDate(lead.created_at)]].map(([k, v]) => (
            <div key={k} className="card" style={{ padding: '10px 12px', boxShadow: 'none' }}><div className="tiny muted">{k}</div><div className="small" style={{ fontWeight: 500, wordBreak: 'break-word' }}>{v || '—'}</div></div>
          ))}
        </div>
        <CustomFieldValues module="leads" extra={lead.extra} />
        {lead.notes && <div className="alert info" style={{ whiteSpace: 'pre-wrap' }}><StickyNote />{lead.notes}</div>}
        <div>
          <h3 style={{ fontSize: 15 }} className="mb8">Activity</h3>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <input className="input grow" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note…" onKeyDown={(e) => e.key === 'Enter' && add()} />
            <Button variant="primary" onClick={add}>Add</Button>
          </div>
          <div className="activity mt16">
            {(acts || []).map((a) => {
              const I = ICONS[a.kind] || StickyNote;
              const o = OUTCOMES.find((x) => x.id === a.outcome);
              return (
                <div key={a.id} className="act">
                  <div className="row small" style={{ gap: 6, alignItems: 'flex-start' }}><I size={14} color="#2F80ED" style={{ flex: 'none', marginTop: 2 }} />
                    <span style={{ fontWeight: 500, whiteSpace: 'pre-wrap' }}>{o && <Badge tone={o.tone} className="mr6">{o.name}</Badge>}{o ? a.body.replace(/^[^.]*\.\s?/, '') : a.body}</span></div>
                  <div className="when">{a.user_name ? `${a.user_name} · ` : ''}{new Date(a.created_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div>
                </div>
              );
            })}
            {acts && acts.length === 0 && <div className="small muted">No activity yet.</div>}
          </div>
        </div>
      </div>
      {logging && <CallLogModal lead={lead} onClose={() => setLogging(false)} onDone={() => { setLogging(false); changed(); }} />}
      {losing && <LostModal lead={lead} onClose={() => setLosing(false)} onDone={() => { setLosing(false); changed(); }} />}
    </Drawer>
  );
}
