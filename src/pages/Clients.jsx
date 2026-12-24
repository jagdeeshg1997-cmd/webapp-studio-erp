import { useMemo, useState } from 'react';
import { Plus, Search, Building2, Phone, Mail, MessageCircle, MapPin, Pencil, FileText, Receipt, KeyRound, FolderKanban, Repeat, ArrowDownLeft, CalendarPlus } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, shortDate, cleanPhone } from '../lib/format.js';
import { Button, Card, Loading, Empty, StatusBadge, Avatar, Progress, Modal, Field, useUi, Badge } from '../components/ui.jsx';
import { FormDrawer, CustomFieldValues } from '../components/FormDrawer.jsx';

const STATES = ['Tamil Nadu', 'Karnataka', 'Kerala', 'Andhra Pradesh', 'Telangana', 'Puducherry', 'Maharashtra', 'Delhi', 'Gujarat', 'West Bengal', 'Uttar Pradesh', 'Rajasthan', 'Other'];

export const clientSchema = [
  { name: 'name', label: 'Business name', required: true, full: true },
  { name: 'contact_person', label: 'Contact person' },
  { name: 'phone', label: 'Phone / WhatsApp', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'category_id', label: 'Industry', type: 'category', module: 'client' },
  { section: 'Address & tax' },
  { name: 'address', label: 'Address', full: true },
  { name: 'city', label: 'City' },
  { name: 'state', label: 'State', type: 'select', options: STATES, hint: 'Used to pick CGST+SGST or IGST.' },
  { name: 'pincode', label: 'PIN code' },
  { name: 'gstin', label: 'GSTIN', placeholder: 'Optional' },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
];

export function Clients({ query }) {
  const { data, reload } = useFetch('/clients');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(query?.new ? {} : null);
  const rows = useMemo(() => (data || []).filter((c) => `${c.name} ${c.contact_person || ''} ${c.phone || ''} ${c.city || ''}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  if (!data) return <Loading />;
  return (
    <>
      <div className="page-head">
        <div><h1>Clients</h1><p>{data.length} clients · {data.filter((c) => c.active_projects).length} with active projects</p></div>
        <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add client</Button>
      </div>
      <Card pad={false}>
        <div className="toolbar"><div className="search" style={{ maxWidth: 320 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clients…" /></div></div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Client</th><th>Contact</th><th>City</th><th>Projects</th><th className="num">Billed</th><th className="num">Received</th><th className="num">Balance</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="click" onClick={() => go(`/clients/${c.id}`)}>
                  <td><div className="row"><Avatar name={c.name} /><div><div className="cell-title">{c.name}</div>{c.category_name && <div className="cell-sub">{c.category_name}</div>}</div></div></td>
                  <td><div className="small">{c.contact_person}</div><div className="cell-sub">{c.phone}</div></td>
                  <td className="muted">{c.city}</td>
                  <td>{c.active_projects ? <Badge tone="blue" dot>{c.active_projects} active</Badge> : <span className="faint small">—</span>}</td>
                  <td className="num">{money(c.billed)}</td>
                  <td className="num">{money(c.received)}</td>
                  <td className={`num ${c.billed - c.received > 0 ? 'strong' : 'muted'}`}>{money(Math.max(0, c.billed - c.received))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <Empty icon={Building2} title="No clients yet">Add a client, or convert a won lead.</Empty>}
        </div>
      </Card>
      {editing && <FormDrawer title={editing.id ? 'Edit client' : 'New client'} resource="clients" module="clients" schema={clientSchema} wide
        initial={{ state: 'Tamil Nadu', ...editing }} onClose={() => setEditing(null)} onSaved={(c) => { reload(); if (c && !editing.id) go(`/clients/${c.id}`); }} />}
    </>
  );
}

export function ClientDetail({ id }) {
  const { isAdmin } = useApp();
  const { data: c, reload } = useFetch(`/clients/${id}`);
  const { data: docs } = useFetch('/documents');
  const { data: projects } = useFetch('/projects');
  const { data: pays } = useFetch('/payments?direction=in');
  const { data: subs } = useFetch('/subscriptions');
  const [editing, setEditing] = useState(false);
  const [portal, setPortal] = useState(false);
  if (!c || !docs || !projects || !pays || !subs) return <Loading />;
  const cid = Number(id);
  const myDocs = docs.filter((d) => d.client_id === cid);
  const myProjects = projects.filter((p) => p.client_id === cid);
  const myPays = pays.filter((p) => p.client_id === cid);
  const mySubs = subs.filter((s) => s.client_id === cid && s.status !== 'cancelled');
  const balance = Math.max(0, c.billed - c.received);

  return (
    <>
      <div className="crumbs"><a href="#/clients">Clients</a> / <span>{c.name}</span></div>
      <div className="page-head">
        <div className="row"><Avatar name={c.name} size="lg" /><div><h1>{c.name}</h1><p>{[c.contact_person, c.city, c.category_name].filter(Boolean).join(' · ')}</p></div></div>
        <div className="page-actions">
          {isAdmin && <Button icon={KeyRound} onClick={() => setPortal(true)}>Portal login</Button>}
          <Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
          <Button icon={CalendarPlus} onClick={() => go(`/calendar?new=1&client=${c.id}`)}>Commitment</Button>
          <Button icon={FileText} onClick={() => go(`/doc/new?type=quotation&client=${c.id}`)}>Quotation</Button>
          <Button variant="primary" icon={Receipt} onClick={() => go(`/doc/new?type=invoice&client=${c.id}`)}>Invoice</Button>
        </div>
      </div>

      <div className="grid g4">
        <div className="card stat"><div className="label">Billed</div><div className="value">{money(c.billed)}</div></div>
        <div className="card stat"><div className="label">Received</div><div className="value">{money(c.received)}</div></div>
        <div className={`card stat ${balance > 0 ? 'hero' : ''}`}><div className="label">Balance due</div><div className="value">{money(balance)}</div></div>
        <div className="card stat"><div className="label">Monthly services</div><div className="value">{money(mySubs.filter((s) => s.status === 'active').reduce((a, s) => a + s.amount, 0))}</div><div className="foot">{mySubs.length} subscription{mySubs.length === 1 ? '' : 's'}</div></div>
      </div>

      <div className="grid g3 mt16" style={{ alignItems: 'start' }}>
        <Card title="Contact">
          <div className="stack" style={{ gap: 10 }}>
            {c.phone && <div className="row small"><Phone size={15} color="#5B636B" /><a href={`tel:${c.phone}`}>{c.phone}</a></div>}
            {c.email && <div className="row small"><Mail size={15} color="#5B636B" /><a href={`mailto:${c.email}`}>{c.email}</a></div>}
            {(c.address || c.city) && <div className="row small" style={{ alignItems: 'flex-start' }}><MapPin size={15} color="#5B636B" /><span>{[c.address, c.city, c.state, c.pincode].filter(Boolean).join(', ')}</span></div>}
            {c.gstin && <div className="small"><span className="muted">GSTIN</span> {c.gstin}</div>}
            <CustomFieldValues module="clients" extra={c.extra} />
            {c.phone && <a className="btn wa sm" href={`https://wa.me/${cleanPhone(c.phone)}`} target="_blank" rel="noreferrer" style={{ alignSelf: 'flex-start' }}><MessageCircle />WhatsApp</a>}
            {c.notes && <div className="alert info">{c.notes}</div>}
          </div>
        </Card>
        <Card className="span2" title="Projects" pad={false} actions={<Button size="sm" icon={Plus} onClick={() => go(`/projects?new=1&client=${c.id}`)}>Project</Button>}>
          <div className="mt8">
            {myProjects.length === 0 && <Empty icon={FolderKanban}>No projects yet.</Empty>}
            {myProjects.map((p) => (
              <div key={p.id} className="list-row click" onClick={() => go(`/projects/${p.id}`)}>
                <div className="grow">
                  <div className="row between"><span className="cell-title">{p.name}</span><StatusBadge status={p.status} /></div>
                  <div className="cell-sub mb8">{shortDate(p.start_date)} – {shortDate(p.end_date)} · {p.done_count}/{p.task_count} tasks</div>
                  <Progress value={p.progress} tone={p.status === 'completed' ? 'green' : ''} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid g2 mt16" style={{ alignItems: 'start' }}>
        <Card title="Documents" pad={false}>
          <div className="table-wrap mt8">
            <table className="tbl">
              <tbody>
                {myDocs.map((d) => (
                  <tr key={d.id} className="click" onClick={() => go(`/doc/${d.id}`)}>
                    <td><div className="cell-title">{d.number}</div><div className="cell-sub" style={{ textTransform: 'capitalize' }}>{d.type.replace('_', ' ')} · {shortDate(d.date)}</div></td>
                    <td className="num">{money(d.total)}</td>
                    <td><StatusBadge status={d.state} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {myDocs.length === 0 && <Empty icon={FileText}>No documents yet.</Empty>}
          </div>
        </Card>
        <div className="stack">
          <Card title="Payments received" pad={false}>
            <div className="mt8">
              {myPays.length === 0 && <Empty icon={ArrowDownLeft}>No payments yet.</Empty>}
              {myPays.map((p) => (
                <div key={p.id} className="list-row click" onClick={() => go(`/receipt/${p.id}`)}>
                  <div className="grow"><div className="cell-title">{money(p.amount)}</div><div className="cell-sub">{p.number} · {shortDate(p.date)}{p.document_number ? ` · ${p.document_number}` : ''}</div></div>
                  <Badge tone="green">{p.mode.toUpperCase()}</Badge>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Subscriptions" pad={false} actions={<Button size="sm" icon={Plus} onClick={() => go(`/subscriptions?new=1&client=${c.id}`)}>Add</Button>}>
            <div className="mt8">
              {mySubs.length === 0 && <Empty icon={Repeat}>No monthly services.</Empty>}
              {mySubs.map((s) => (
                <div key={s.id} className="list-row">
                  <div className="grow"><div className="cell-title">{s.name}</div><div className="cell-sub">{money(s.amount)}/month · next {shortDate(s.next_due_date)}</div></div>
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {editing && <FormDrawer title="Edit client" resource="clients" module="clients" schema={clientSchema} wide initial={c}
        onClose={() => setEditing(false)} onSaved={(x) => (x ? reload() : go('/clients'))} />}
      {portal && <PortalAccess client={c} onClose={() => setPortal(false)} hasActive={myProjects.some((p) => ['planning', 'active', 'on_hold'].includes(p.status))} />}
    </>
  );
}

function PortalAccess({ client, onClose, hasActive }) {
  const { toast } = useUi();
  const { data: users, reload } = useFetch('/users');
  const [f, setF] = useState({ name: client.contact_person || client.name, email: client.email || '', password: '' });
  const [err, setErr] = useState('');
  if (!users) return null;
  const logins = users.filter((u) => u.client_id === client.id);
  const create = async () => {
    setErr('');
    try {
      await api.post('/users', { ...f, role: 'client', client_id: client.id });
      toast('Portal login created');
      setF({ ...f, password: '' });
      reload();
    } catch (e) { setErr(e.message); }
  };
  const toggle = async (u) => { await api.put(`/users/${u.id}`, { active: !u.active }); reload(); };
  return (
    <Modal title="Client portal access" sub={`Let ${client.name} see their project progress, documents and payments.`} onClose={onClose} wide
      footer={<Button onClick={onClose}>Done</Button>}>
      <div className="stack">
        {!hasActive && <div className="alert warn">This client has no active project, so they can't sign in yet. The portal opens while a project is planning, active or on hold.</div>}
        {logins.map((u) => (
          <div key={u.id} className="row card" style={{ padding: 12, boxShadow: 'none' }}>
            <Avatar name={u.name} /><div className="grow"><div className="strong">{u.name}</div><div className="small muted">{u.email} · last sign-in {u.last_login_at ? shortDate(u.last_login_at) : 'never'}</div></div>
            <Button size="sm" onClick={() => toggle(u)}>{u.active ? 'Disable' : 'Enable'}</Button>
          </div>
        ))}
        <div className="form-section" style={{ marginTop: 0 }}>Create a login</div>
        {err && <div className="alert error">{err}</div>}
        <div className="form-grid">
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Temporary password" hint="Share it with the client; they can change it after signing in." className="full">
            <div className="row"><input className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
              <Button onClick={() => setF({ ...f, password: Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6).toUpperCase() })}>Generate</Button></div>
          </Field>
        </div>
        <div><Button variant="primary" onClick={create}>Create login</Button></div>
      </div>
    </Modal>
  );
}
