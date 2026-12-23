import { useEffect, useMemo, useState } from 'react';
import { Plus, LayoutGrid, List, Users, BarChart3, Search, Upload, UserPlus, Hand, Contact, SlidersHorizontal } from 'lucide-react';
import { useApp, useFetch } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, shortDate, todayISO, compact, initials } from '../lib/format.js';
import { Button, Menu, Segmented, Loading, Empty, Card, useUi, label } from '../components/ui.jsx';
import { FormDrawer } from '../components/FormDrawer.jsx';
import { LeadCard, LeadDetail, LostModal, StageBadge, PriorityDot, OwnerChip, followLabel } from '../components/Crm.jsx';
import LeadImport from '../components/LeadImport.jsx';
import { canPickContacts, parseVcf } from '../lib/contacts.js';
import { useDnd } from '../lib/dnd.js';
import { STAGES, STAGE_IDS, isOpen, boardStage, PRIORITIES, LEAD_TYPES, outcomeName, CHANNELS } from '../lib/crm.js';

export const LEAD_STATUSES = STAGE_IDS.filter((s) => s !== 'prospect');

export const leadSchema = [
  { name: 'lead_type', label: 'Type', type: 'select', required: true, full: true, options: LEAD_TYPES.map((t) => ({ value: t.id, label: t.name })) },
  { name: 'name', label: 'Contact name', required: true },
  { name: 'company', label: 'Company / business' },
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'city', label: 'City' },
  { name: 'source_id', label: 'Source', type: 'category', module: 'lead_source', empty: 'Unknown' },
  { name: 'service_interest', label: 'Interested in', full: true, placeholder: 'e.g. Website + GMB setup' },
  { name: 'status', label: 'Stage', type: 'select', required: true, options: STAGES.filter((s) => s.id !== 'prospect').map((s) => ({ value: s.id, label: s.id === 'new' ? 'New' : s.name })) },
  { name: 'priority', label: 'Temperature', type: 'select', options: PRIORITIES.map((p) => ({ value: p.id, label: p.name })) },
  { name: 'value', label: 'Expected value (₹)', type: 'number' },
  { name: 'follow_up_date', label: 'Next follow-up', type: 'date' },
  { name: 'owner_id', label: 'Follow-up by', type: 'user' },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
];

const CLOSED_LIMIT = 15;

export default function Leads({ query }) {
  const { data, reload } = useFetch('/leads');
  const { user, lookups } = useApp();
  const { toast } = useUi();
  const [view, setView] = useState(() => localStorage.getItem('ws.leads.view2') || 'board');
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState(() => localStorage.getItem('ws.leads.owner') || (user.role === 'admin' ? 'all' : 'me'));
  const [prio, setPrio] = useState('');
  const [type, setType] = useState('');
  const [editing, setEditing] = useState(query.new ? {} : null);
  const [openId, setOpenId] = useState(query.open ? Number(query.open) : null);
  const [losing, setLosing] = useState(null);
  const [importing, setImporting] = useState(query.import ? 'file' : null);
  const [rows, setRows] = useState(null);
  const [showClosed, setShowClosed] = useState({});
  const [filters, setFilters] = useState(false);
  useEffect(() => localStorage.setItem('ws.leads.view2', view), [view]);
  useEffect(() => localStorage.setItem('ws.leads.owner', owner), [owner]);
  useEffect(() => { if (data) setRows(data); }, [data]);
  const team = lookups?.users || [];

  const leads = useMemo(() => {
    const s = q.toLowerCase();
    return (rows || []).filter((l) => (!s || `${l.name} ${l.company || ''} ${l.phone || ''} ${l.email || ''} ${l.service_interest || ''} ${l.city || ''}`.toLowerCase().includes(s))
      && (owner === 'all' || (owner === 'me' && l.owner_id === user.id) || (owner === 'none' && !l.owner_id) || String(l.owner_id) === owner)
      && (!prio || l.priority === prio) && (!type || (l.lead_type || 'enquiry') === type));
  }, [rows, q, owner, prio, type, user.id]);

  const patch = (id, p) => setRows((rs) => rs.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const drag = useDnd(async (lead, key) => {
    const [kind, val] = key.split(':');
    const who = lead.company || lead.name;
    try {
      if (kind === 'stage') {
        if (boardStage(lead) === val) return;
        if (val === 'lost') return setLosing(lead);
        patch(lead.id, val === 'prospect' ? { status: 'new', lead_type: 'prospect' } : val === 'new' ? { status: 'new', lead_type: 'enquiry' } : { status: val });
        const r = await api.post(`/leads/${lead.id}/stage`, { status: val });
        toast(r.project_id ? `${who} won. Project opened in Projects` : `${who} → ${STAGES.find((s) => s.id === val).name}`);
      } else if (kind === 'owner') {
        const id = val === 'none' ? null : Number(val);
        if ((lead.owner_id || null) === id) return;
        const u = team.find((t) => t.id === id);
        patch(lead.id, { owner_id: id, owner_name: u?.name || null });
        await api.post(`/leads/${lead.id}/assign`, { owner_id: id });
        toast(u ? `${who} handed to ${u.name} for follow-up` : `${who} unassigned`);
      }
    } catch (e) { toast(e.message, 'error'); }
    reload();
  });

  if (!rows) return <Loading />;
  const filterCount = (owner !== 'all' ? 1 : 0) + (type ? 1 : 0) + (prio ? 1 : 0);
  const openLead = rows.find((l) => l.id === openId);
  const openCount = rows.filter(isOpen).length;
  const dueCount = rows.filter((l) => isOpen(l) && l.follow_up_date && l.follow_up_date <= todayISO()).length;

  return (
    <>
      <div className="page-head">
        <div><h1>Leads</h1><p>{openCount} open{dueCount ? ` · ${dueCount} to follow up` : ''}</p></div>
        <div className="page-actions">
          <Menu trigger={(t) => <Button variant="primary" icon={Plus} onClick={t}>Add lead</Button>}>
            <button onClick={() => setEditing({ lead_type: 'prospect' })}><UserPlus />New lead</button>
            <button onClick={() => setEditing({ lead_type: 'enquiry' })}><Plus />Enquiry</button>
            <hr />
            <button onClick={() => setImporting('contacts')}><Contact />From phone contacts</button>
            <button onClick={() => setImporting('file')}><Upload />Import Excel / sheet</button>
          </Menu>
        </div>
      </div>

      <div className="crm-toolbar">
        <div className="search"><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search leads" /></div>
        <Button className={`filter-btn ${filterCount ? 'on' : ''}`} icon={SlidersHorizontal} onClick={() => setFilters((f) => !f)} aria-label="Filters">
          <span className="hide-sm">Filters</span>{filterCount > 0 && <span className="fcount">{filterCount}</span>}
        </Button>
        {filters && (
          <div className="crm-filters">
            <select className="select" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Whose leads">
              <option value="all">Everyone</option>
              <option value="me">Mine</option>
              <option value="none">Not assigned</option>
              {team.filter((u) => u.id !== user.id).map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
            </select>
            <select className="select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
              <option value="">All types</option>
              <option value="prospect">New leads</option>
              <option value="enquiry">Enquiries</option>
            </select>
            <select className="select" value={prio} onChange={(e) => setPrio(e.target.value)} aria-label="Temperature">
              <option value="">Hot, warm, cold</option>
              {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.name} only</option>)}
            </select>
            {filterCount > 0 && <Button variant="ghost" size="sm" onClick={() => { setOwner('all'); setType(''); setPrio(''); }}>Clear</Button>}
          </div>
        )}
        <Segmented value={view} onChange={setView} items={[
          { value: 'board', label: 'Pipeline', icon: LayoutGrid }, { value: 'team', label: 'Team', icon: Users },
          { value: 'list', label: 'List', icon: List }, { value: 'report', label: 'Report', icon: BarChart3 }]} />
      </div>

      {view === 'board' && (
        <>
          <TeamStrip team={team} leads={rows} />
          <div className="kanban crm-board" data-dnd-scope>
            {STAGES.map((s) => {
              let col = leads.filter((l) => boardStage(l) === s.id);
              const closed = s.id === 'won' || s.id === 'lost';
              const total = col.length;
              const sum = col.reduce((a, l) => a + (l.value || 0), 0);
              if (closed && !showClosed[s.id]) col = col.slice(0, CLOSED_LIMIT);
              return (
                <div key={s.id} className="kcol" data-drop={`stage:${s.id}`} style={{ '--c': s.color }}>
                  <div className="kcol-head" title={s.hint}><span className="kdot" />{s.name}<span className="n">{total}</span><span className="sum">{compact(sum)}</span></div>
                  <div className="kcards">
                    {col.map((l) => <LeadCard key={l.id} lead={l} onOpen={(x) => setOpenId(x.id)} drag={drag} />)}
                    {closed && total > CLOSED_LIMIT && !showClosed[s.id] && <Button variant="ghost" size="sm" onClick={() => setShowClosed({ ...showClosed, [s.id]: true })}>Show all {total}</Button>}
                    {(s.id === 'new' || s.id === 'prospect') && <Button variant="ghost" size="sm" icon={Plus} onClick={() => setEditing({ status: 'new', lead_type: s.id === 'prospect' ? 'prospect' : 'enquiry' })}>Add</Button>}
                    {total === 0 && s.id !== 'new' && s.id !== 'prospect' && <div className="kempty">Drop here</div>}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="tiny muted mt8 touch-hint"><Hand size={12} /> Press and hold a card to move it, or drop it on a person to hand it over.</p>
        </>
      )}

      {view === 'team' && <TeamBoard team={team} leads={leads.filter(isOpen)} drag={drag} onOpen={(x) => setOpenId(x.id)} />}

      {view === 'list' && (
        <Card pad={false}>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Lead</th><th>Stage</th><th>Follow-up by</th><th>Next follow-up</th><th>Last call</th><th>Came from</th><th className="num">Value</th></tr></thead>
              <tbody>
                {leads.map((l) => {
                  const f = followLabel(l);
                  return (
                    <tr key={l.id} className="click" onClick={() => setOpenId(l.id)}>
                      <td><div className="cell-title row" style={{ gap: 6 }}>{l.company || l.name}{l.priority === 'hot' && <PriorityDot p="hot" />}</div><div className="cell-sub">{l.company ? l.name : ''} {l.phone}</div></td>
                      <td><StageBadge status={boardStage(l)} />{l.status === 'lost' && l.lost_reason && <div className="cell-sub">{l.lost_reason}</div>}</td>
                      <td className="small">{l.owner_name || <span className="muted">Not assigned</span>}</td>
                      <td className={`small ${f?.late ? 'overdue' : 'muted'}`}>{f ? `${shortDate(l.follow_up_date)} · ${f.text}` : '—'}</td>
                      <td className="small muted">{l.last_call_outcome ? `${outcomeName(l.last_call_outcome)} (${l.call_attempts})` : '—'}</td>
                      <td className="small">{l.source_name || CHANNELS[l.channel]}</td>
                      <td className="num">{money(l.value)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {leads.length === 0 && <Empty title="No leads here">Add an enquiry, import a sheet, or change the filters.</Empty>}
          </div>
        </Card>
      )}

      {view === 'report' && <Report leads={rows} />}

      {editing && (
        <FormDrawer title={editing.id ? 'Edit lead' : editing.lead_type === 'prospect' ? 'New lead' : 'Enquiry'} resource="leads" module="leads" schema={leadSchema}
          initial={{ status: 'new', priority: 'warm', lead_type: 'enquiry', follow_up_date: todayISO(), owner_id: editing.id ? undefined : user.id, ...editing }}
          onClose={() => setEditing(null)} onSaved={() => reload()}
          top={editing.id ? undefined : (fill) => <ContactFill fill={fill} />} />
      )}
      {openLead && !editing && (
        <LeadDetail lead={openLead} onClose={() => setOpenId(null)} onEdit={() => setEditing(openLead)} onChanged={reload} />
      )}
      {losing && <LostModal lead={losing} onClose={() => setLosing(null)} onDone={() => { setLosing(null); reload(); }} />}
      {importing && <LeadImport initialTab={importing} onClose={() => setImporting(null)} onDone={reload} />}
    </>
  );
}

/** Drop a pipeline card on a person to hand them the follow-up. */
function TeamStrip({ team, leads }) {
  const open = leads.filter(isOpen);
  return (
    <div className="team-strip-wrap">
      <div className="team-strip">
        {[{ id: 'none', name: 'Not assigned' }, ...team].map((u) => {
          const mine = open.filter((l) => (u.id === 'none' ? !l.owner_id : l.owner_id === u.id));
          const due = mine.filter((l) => l.follow_up_date && l.follow_up_date <= todayISO()).length;
          return (
            <div key={u.id} className="team-drop" data-drop={`owner:${u.id}`}>
              {u.id === 'none' ? <span className="owner-chip none"><UserPlus size={13} /></span> : <span className="owner-chip">{initials(u.name)}</span>}
              <div style={{ minWidth: 0 }}><div className="small strong ellipsis">{u.name}</div><div className="tiny muted">{mine.length} open{due ? ` · ${due} due` : ''}</div></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Columns per person: drag between people to reassign. Each lead keeps its stage. */
function TeamBoard({ team, leads, drag, onOpen }) {
  const cols = [{ id: 'none', name: 'Not assigned' }, ...team];
  return (
    <div className="kanban crm-board" data-dnd-scope>
      {cols.map((u) => {
        const col = leads.filter((l) => (u.id === 'none' ? !l.owner_id : l.owner_id === u.id))
          .sort((a, b) => (a.follow_up_date || '9') < (b.follow_up_date || '9') ? -1 : 1);
        const due = col.filter((l) => l.follow_up_date && l.follow_up_date <= todayISO()).length;
        return (
          <div key={u.id} className="kcol" data-drop={`owner:${u.id}`} style={{ '--c': u.id === 'none' ? '#94A3B8' : '#2F80ED' }}>
            <div className="kcol-head"><OwnerChip name={u.id === 'none' ? null : u.name} /><span className="ellipsis">{u.name}</span><span className="n">{col.length}</span>{due > 0 && <span className="sum overdue">{due} due</span>}</div>
            <div className="kcards">
              {col.map((l) => <LeadCard key={l.id} lead={l} onOpen={onOpen} drag={drag} showStage />)}
              {col.length === 0 && <div className="kempty">Drop a lead here to assign it</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Report({ leads }) {
  const { data: st } = useFetch('/crm/stats');
  const counts = Object.fromEntries(STAGES.map((s) => [s.id, leads.filter((l) => l.status === s.id)]));
  // Leads that reached a stage = leads now at that stage or any later one (lost leads are counted at the stage they were lost from only when known; here they count as reaching "New").
  const order = STAGE_IDS.filter((s) => s !== 'lost' && s !== 'prospect');
  const reached = order.map((s, i) => ({ s, n: order.slice(i).reduce((a, k) => a + counts[k].length, 0) + (i === 0 ? counts.lost.length : 0) }));
  const won = counts.won.length, lost = counts.lost.length;
  const winRate = won + lost ? Math.round((won / (won + lost)) * 100) : null;
  const max = Math.max(1, reached[0].n);
  return (
    <div className="grid g2 crm-report">
      <Card title="Conversion funnel" sub="How many leads reached each stage">
        <div className="stack" style={{ gap: 10 }}>
          {reached.map(({ s, n }) => {
            const st0 = STAGES.find((x) => x.id === s);
            return (
              <div key={s}>
                <div className="row small"><span className="grow">{st0.name}</span><span className="strong">{n}</span><span className="muted" style={{ width: 48, textAlign: 'right' }}>{Math.round((n / max) * 100)}%</span></div>
                <div className="bar mt8" style={{ height: 8 }}><i style={{ width: `${(n / max) * 100}%`, background: st0.color }} /></div>
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="Results">
        <div className="grid g2" style={{ gap: 10 }}>
          {[['Win rate', winRate === null ? '—' : `${winRate}%`, `${won} won · ${lost} lost`],
            ['Won value', money(counts.won.reduce((a, l) => a + l.value, 0)), 'all time'],
            ['Open pipeline', money(leads.filter(isOpen).reduce((a, l) => a + l.value, 0)), `${leads.filter(isOpen).length} open leads`],
            ['Average time to win', st?.avg_days_to_win != null ? `${st.avg_days_to_win} days` : '—', 'from enquiry to Won']].map(([k, v, s]) => (
            <div key={k} className="card" style={{ padding: 12, boxShadow: 'none' }}><div className="tiny muted">{k}</div><div style={{ fontSize: 20, fontWeight: 700, color: 'var(--navy)' }}>{v}</div><div className="tiny muted">{s}</div></div>
          ))}
        </div>
        {st?.by_type?.length > 0 && (
          <div className="mt16"><div className="small strong mb8">New leads vs enquiries</div>
            {st.by_type.map((r) => <div key={r.lead_type} className="row small" style={{ padding: '3px 0' }}><span className="grow">{r.lead_type === 'prospect' ? 'New leads' : 'Enquiries'}</span><span className="muted">{r.n} leads · {r.won} won</span><span className="strong" style={{ width: 48, textAlign: 'right' }}>{r.won + r.lost ? `${Math.round((r.won / (r.won + r.lost)) * 100)}%` : '—'}</span></div>)}
          </div>
        )}
        {st?.lost_reasons?.length > 0 && (
          <div className="mt16"><div className="small strong mb8">Why leads were lost</div>
            {st.lost_reasons.map((r) => <div key={r.reason} className="row small" style={{ padding: '3px 0' }}><span className="grow">{r.reason}</span><span className="strong">{r.n}</span></div>)}
          </div>
        )}
      </Card>
      <Card title="By source" pad={false}>
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Source</th><th className="num">Leads</th><th className="num">Won</th><th className="num">Win rate</th><th className="num">Won value</th></tr></thead>
          <tbody>{(st?.by_source || []).map((r) => (
            <tr key={r.source}><td>{r.source}</td><td className="num">{r.n}</td><td className="num">{r.won}</td>
              <td className="num">{r.won + r.lost ? `${Math.round((r.won / (r.won + r.lost)) * 100)}%` : '—'}</td><td className="num">{money(r.won_value)}</td></tr>
          ))}</tbody>
        </table></div>
      </Card>
      <Card title="Team this month" pad={false}>
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Person</th><th className="num">Open</th><th className="num">Due</th><th className="num">Calls</th><th className="num">Won</th><th className="num">Won value</th></tr></thead>
          <tbody>{(st?.team || []).map((r) => (
            <tr key={r.id}><td>{r.name}</td><td className="num">{r.open}</td><td className={`num ${r.due ? 'overdue' : ''}`}>{r.due}</td><td className="num">{r.calls_month}</td><td className="num">{r.won_month}</td><td className="num">{money(r.won_value)}</td></tr>
          ))}</tbody>
        </table></div>
      </Card>
    </div>
  );
}

/** In the Add lead / Add enquiry form: pick one person from the phone's contacts to fill name, phone and email. */
function ContactFill({ fill }) {
  const { toast } = useUi();
  const vcf = async (f) => {
    if (!f) return;
    const r = parseVcf(await f.text())[0];
    if (!r) return toast('No contact with a phone number or email in that file.', 'error');
    fill({ name: r.Name, phone: r.Phone, email: r.Email, company: r.Company || undefined });
  };
  if (canPickContacts()) {
    return (
      <Button type="button" icon={Contact} className="w100" onClick={async () => {
        try {
          const [c] = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: false });
          if (c) fill({ name: (c.name || [])[0] || '', phone: (c.tel || [])[0] || '', email: (c.email || [])[0] || '' });
        } catch (e) { if (e?.name !== 'AbortError') toast('Could not open your contacts.', 'error'); }
      }}>Pick from phone contacts</Button>
    );
  }
  return (
    <label className="btn w100" style={{ cursor: 'pointer' }}><Contact />Fill from a contact card (.vcf)
      <input type="file" accept=".vcf,text/vcard,text/x-vcard" hidden onChange={(e) => vcf(e.target.files[0])} />
    </label>
  );
}

export { label };
