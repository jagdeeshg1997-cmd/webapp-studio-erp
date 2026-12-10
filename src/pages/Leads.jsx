import { useEffect, useMemo, useState } from 'react';
import { Plus, LayoutGrid, List, Phone, Calendar, MessageCircle, Mail, UserCheck, FileText, Pencil, StickyNote, PhoneCall, Search } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, shortDate, relDays, todayISO, cleanPhone, compact } from '../lib/format.js';
import { Button, Badge, StatusBadge, Segmented, Loading, Empty, Drawer, Card, label, useUi, Avatar } from '../components/ui.jsx';
import { FormDrawer, CustomFieldValues } from '../components/FormDrawer.jsx';

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];

export const leadSchema = [
  { name: 'name', label: 'Contact name', required: true },
  { name: 'company', label: 'Company / business' },
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'city', label: 'City' },
  { name: 'source_id', label: 'Source', type: 'category', module: 'lead_source', empty: 'Unknown' },
  { name: 'service_interest', label: 'Interested in', full: true, placeholder: 'e.g. Website + GMB setup' },
  { name: 'status', label: 'Stage', type: 'select', required: true, options: LEAD_STATUSES.map((s) => ({ value: s, label: label(s) })) },
  { name: 'value', label: 'Expected value (₹)', type: 'number' },
  { name: 'follow_up_date', label: 'Next follow-up', type: 'date' },
  { name: 'owner_id', label: 'Owner', type: 'user' },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
];

function LeadCard({ lead, onOpen, onDragStart }) {
  const late = lead.follow_up_date && lead.follow_up_date < todayISO() && !['won', 'lost'].includes(lead.status);
  return (
    <div className="kcard" draggable onDragStart={(e) => onDragStart(e, lead)} onDragEnd={(e) => e.currentTarget.classList.remove('dragging')} onClick={() => onOpen(lead)}>
      <h4 className="ellipsis">{lead.company || lead.name}</h4>
      <div className="small muted ellipsis">{lead.company ? lead.name : lead.city}</div>
      {lead.service_interest && <div className="small mt8" style={{ color: 'var(--ink)' }}>{lead.service_interest}</div>}
      <div className="meta">
        {lead.value > 0 && <span className="strong" style={{ fontSize: 12.5 }}>{money(lead.value)}</span>}
        {lead.source_name && <span className="chip"><i style={{ background: lead.source_color }} />{lead.source_name}</span>}
        {lead.follow_up_date && !['won', 'lost'].includes(lead.status) && (
          <span className={late ? 'overdue' : ''} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Calendar />{relDays(lead.follow_up_date)}</span>
        )}
      </div>
    </div>
  );
}

export default function Leads({ query }) {
  const { data, setData, reload } = useFetch('/leads');
  const { toast } = useUi();
  const [view, setView] = useState(() => localStorage.getItem('ws.leads.view') || 'board');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(query.new ? {} : null);
  const [openId, setOpenId] = useState(query.open ? Number(query.open) : null);
  const [over, setOver] = useState(null);
  useEffect(() => localStorage.setItem('ws.leads.view', view), [view]);

  const leads = useMemo(() => {
    const s = q.toLowerCase();
    return (data || []).filter((l) => !s || `${l.name} ${l.company || ''} ${l.phone || ''} ${l.service_interest || ''}`.toLowerCase().includes(s));
  }, [data, q]);
  if (!data) return <Loading />;

  const onDragStart = (e, lead) => { e.dataTransfer.setData('text/plain', String(lead.id)); e.currentTarget.classList.add('dragging'); };
  const onDrop = async (e, status) => {
    e.preventDefault();
    setOver(null);
    const id = Number(e.dataTransfer.getData('text/plain'));
    const lead = data.find((l) => l.id === id);
    if (!lead || lead.status === status) return;
    setData(data.map((l) => (l.id === id ? { ...l, status } : l)));
    try {
      await api.put(`/leads/${id}`, { status });
      await api.post(`/leads/${id}/activities`, { kind: 'status', body: `Moved to ${label(status)}` });
      toast(`${lead.company || lead.name} moved to ${label(status)}`);
    } catch (err) { toast(err.message, 'error'); reload(); }
  };
  const openLead = data.find((l) => l.id === openId);

  return (
    <>
      <div className="page-head">
        <div><h1>Leads & Enquiries</h1><p>{data.filter((l) => !['won', 'lost'].includes(l.status)).length} open · drag cards between stages</p></div>
        <div className="page-actions">
          <Segmented value={view} onChange={setView} items={[{ value: 'board', label: 'Board', icon: LayoutGrid }, { value: 'list', label: 'List', icon: List }]} />
          <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add enquiry</Button>
        </div>
      </div>
      <div className="search mb16" style={{ maxWidth: 360 }}>
        <Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter leads…" />
      </div>

      {view === 'board' ? (
        <div className="kanban">
          {LEAD_STATUSES.map((s) => {
            const col = leads.filter((l) => l.status === s);
            return (
              <div key={s} className={`kcol ${over === s ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)} onDrop={(e) => onDrop(e, s)}>
                <div className="kcol-head"><StatusBadge status={s} /><span className="n">{col.length}</span><span className="sum">{compact(col.reduce((a, l) => a + l.value, 0))}</span></div>
                <div className="kcards">
                  {col.map((l) => <LeadCard key={l.id} lead={l} onOpen={(x) => setOpenId(x.id)} onDragStart={onDragStart} />)}
                  {s === 'new' && <Button variant="ghost" size="sm" icon={Plus} onClick={() => setEditing({ status: 'new' })}>Add</Button>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card pad={false}>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Lead</th><th>Interested in</th><th>Source</th><th>Stage</th><th>Follow-up</th><th className="num">Value</th></tr></thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id} className="click" onClick={() => setOpenId(l.id)}>
                    <td><div className="cell-title">{l.company || l.name}</div><div className="cell-sub">{l.company ? l.name : ''} {l.phone}</div></td>
                    <td className="small">{l.service_interest}</td>
                    <td>{l.source_name && <span className="chip"><i style={{ background: l.source_color }} />{l.source_name}</span>}</td>
                    <td><StatusBadge status={l.status} /></td>
                    <td className={`small ${l.follow_up_date < todayISO() && !['won', 'lost'].includes(l.status) ? 'overdue' : 'muted'}`}>{shortDate(l.follow_up_date)}</td>
                    <td className="num">{money(l.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {leads.length === 0 && <Empty title="No leads yet">Add your first enquiry to start tracking it.</Empty>}
          </div>
        </Card>
      )}

      {editing && (
        <FormDrawer title={editing.id ? 'Edit enquiry' : 'New enquiry'} resource="leads" module="leads" schema={leadSchema}
          initial={{ status: 'new', follow_up_date: todayISO(), ...editing }} onClose={() => setEditing(null)} onSaved={() => reload()} />
      )}
      {openLead && !editing && (
        <LeadDetail lead={openLead} onClose={() => setOpenId(null)} onEdit={() => setEditing(openLead)} onChanged={reload} />
      )}
    </>
  );
}

function LeadDetail({ lead, onClose, onEdit, onChanged }) {
  const { toast } = useUi();
  const { refresh } = useApp();
  const { data: acts, reload } = useFetch(`/leads/${lead.id}/activities`);
  const [note, setNote] = useState('');
  const [kind, setKind] = useState('note');
  const add = async () => {
    if (!note.trim()) return;
    await api.post(`/leads/${lead.id}/activities`, { kind, body: note });
    setNote('');
    reload();
    onChanged();
  };
  const convert = async () => {
    const r = await api.post(`/leads/${lead.id}/convert`);
    toast('Converted to client');
    await refresh();
    onChanged();
    return r.client_id;
  };
  const quote = async () => {
    const clientId = lead.client_id || (await convert());
    go(`/doc/new?type=quotation&client=${clientId}&lead=${lead.id}`);
  };
  const setStatus = async (status) => {
    await api.put(`/leads/${lead.id}`, { status });
    await api.post(`/leads/${lead.id}/activities`, { kind: 'status', body: `Moved to ${label(status)}` });
    reload(); onChanged();
  };
  const ICONS = { note: StickyNote, call: PhoneCall, status: UserCheck, meeting: Calendar };

  return (
    <Drawer title={lead.company || lead.name} sub={lead.company ? lead.name : lead.city} onClose={onClose} wide
      footer={<>
        <Button icon={Pencil} className="left" onClick={onEdit}>Edit</Button>
        {!lead.client_id && <Button icon={UserCheck} onClick={convert}>Convert to client</Button>}
        {lead.client_id && <Button icon={UserCheck} onClick={() => go(`/clients/${lead.client_id}`)}>Open client</Button>}
        <Button variant="primary" icon={FileText} onClick={quote}>Create quotation</Button>
      </>}>
      <div className="stack">
        <div className="row wrap">
          {lead.phone && <a className="btn sm" href={`tel:${lead.phone}`}><Phone />Call</a>}
          {lead.phone && <a className="btn sm wa" href={`https://wa.me/${cleanPhone(lead.phone)}`} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp</a>}
          {lead.email && <a className="btn sm" href={`mailto:${lead.email}`}><Mail />Email</a>}
        </div>
        <div>
          <div className="small muted mb8">Stage</div>
          <div className="tabs">
            {LEAD_STATUSES.map((s) => <button key={s} className={`tab ${lead.status === s ? 'on' : ''}`} onClick={() => setStatus(s)}>{label(s)}</button>)}
          </div>
        </div>
        <div className="grid g2" style={{ gap: 10 }}>
          {[['Interested in', lead.service_interest], ['Expected value', money(lead.value)], ['Source', lead.source_name], ['Next follow-up', lead.follow_up_date ? `${shortDate(lead.follow_up_date)} (${relDays(lead.follow_up_date)})` : '—'],
            ['Phone', lead.phone], ['Email', lead.email], ['City', lead.city], ['Owner', lead.owner_name]].map(([k, v]) => (
            <div key={k} className="card" style={{ padding: '10px 12px', boxShadow: 'none' }}><div className="tiny muted">{k}</div><div className="small" style={{ fontWeight: 500 }}>{v || '—'}</div></div>
          ))}
        </div>
        <CustomFieldValues module="leads" extra={lead.extra} />
        {lead.notes && <div className="alert info"><StickyNote />{lead.notes}</div>}
        <div>
          <h3 style={{ fontSize: 15 }} className="mb8">Activity</h3>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <select className="select" style={{ width: 120 }} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="note">Note</option><option value="call">Call</option><option value="meeting">Meeting</option>
            </select>
            <input className="input grow" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened?" onKeyDown={(e) => e.key === 'Enter' && add()} />
            <Button variant="primary" onClick={add}>Add</Button>
          </div>
          <div className="activity mt16">
            {(acts || []).map((a) => {
              const I = ICONS[a.kind] || StickyNote;
              return (
                <div key={a.id} className="act">
                  <div className="row small" style={{ gap: 6 }}><I size={14} color="#2F80ED" /><span style={{ fontWeight: 500 }}>{a.body}</span></div>
                  <div className="when">{a.user_name ? `${a.user_name} · ` : ''}{new Date(a.created_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div>
                </div>
              );
            })}
            {acts && acts.length === 0 && <div className="small muted">No activity yet.</div>}
          </div>
        </div>
      </div>
    </Drawer>
  );
}

export { Avatar, Badge };
