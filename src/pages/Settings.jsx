import { useState } from 'react';
import { Building2, Percent, Hash, Landmark, FileText, Share2, Tags, SlidersHorizontal, Users, Globe, Database, CloudUpload, Store, Printer, Plus, Trash2, Pencil, AlertTriangle } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { shortDate } from '../lib/format.js';
import { Button, Card, Field, Switch, Loading, Badge, Modal, ColorPicker, useUi, Avatar, label } from '../components/ui.jsx';
import { fyStartYear } from '../../shared/calc.js';
import { useSendingStatus } from '../components/Sending.jsx';
import BackupSettings from '../components/BackupSettings.jsx';

const TABS = [
  { id: 'business', label: 'Business', icon: Building2 },
  { id: 'tax', label: 'GST & tax', icon: Percent },
  { id: 'numbering', label: 'Numbering', icon: Hash },
  { id: 'bank', label: 'Bank & UPI', icon: Landmark },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'sending', label: 'WhatsApp & Email', icon: Share2 },
  { id: 'categories', label: 'Categories', icon: Tags },
  { id: 'fields', label: 'Custom fields', icon: SlidersHorizontal },
  { id: 'users', label: 'Users & access', icon: Users },
  { id: 'branches', label: 'Branches', icon: Store },
  { id: 'portal', label: 'Client portal', icon: Globe },
  { id: 'backup', label: 'Backup', icon: CloudUpload },
  { id: 'data', label: 'Demo data', icon: Database },
];

export default function Settings({ tab = 'business' }) {
  const { isAdmin } = useApp();
  if (!isAdmin) return <Card><div className="alert warn"><AlertTriangle />Only admins can change settings.</div></Card>;
  return (
    <>
      <div className="page-head"><div><h1>Settings</h1><p>Your business details, tax, numbering, categories and access.</p></div></div>
      <div className="underline-tabs">
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(`/settings/${t.id}`)}><t.icon />{t.label}</button>)}
      </div>
      {tab === 'business' && <SectionForm section="business" fields={[
        ['name', 'Business name'], ['owner', 'Owner name (shown in document footer)'], ['phone', 'Phone'], ['email', 'Email'], ['website', 'Website'], ['pan', 'PAN (optional)'],
        ['address', 'Address line', true], ['city', 'City'], ['pincode', 'PIN code'], ['state', 'State'],
      ]} />}
      {tab === 'tax' && <TaxSettings />}
      {tab === 'numbering' && <NumberingSettings />}
      {tab === 'bank' && <SectionForm section="bank" note="Shown on sale orders, invoices and receipts. With a UPI ID, invoices get a scan-to-pay QR code for the balance due." fields={[
        ['account_name', 'Account name'], ['bank_name', 'Bank name'], ['account_no', 'Account number'], ['ifsc', 'IFSC'], ['branch', 'Branch'], ['upi_id', 'UPI ID (e.g. webappstudio@okaxis)'],
      ]} />}
      {tab === 'documents' && <DocumentSettings />}
      {tab === 'sending' && <SendingSettings />}
      {tab === 'categories' && <Categories />}
      {tab === 'fields' && <CustomFields />}
      {tab === 'users' && <UsersAdmin />}
      {tab === 'branches' && <Branches />}
      {tab === 'portal' && <PortalSettings />}
      {tab === 'backup' && <BackupSettings />}
      {tab === 'data' && <DemoData />}
    </>
  );
}

function useSection(section) {
  const { settings, setSettings, refresh } = useApp();
  const { toast } = useUi();
  const [v, setV] = useState(settings[section]);
  const [busy, setBusy] = useState(false);
  const save = async (value = v) => {
    setBusy(true);
    try { const s = await api.put(`/settings/${section}`, value); setSettings(s); refresh(); toast('Settings saved'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return [v, setV, save, busy];
}

function SectionForm({ section, fields, note, bare }) {
  const [v, setV, save, busy] = useSection(section);
  const Wrap = bare ? 'div' : Card;
  return (
    <Wrap>
      {note && <div className="alert info mb16">{note}</div>}
      <div className="form-grid">
        {fields.map(([k, lbl, full, type]) => (
          <Field key={k} label={lbl} className={full ? 'full' : ''}>
            {type === 'textarea' ? <textarea className="textarea" rows={9} value={v[k] || ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
              : <input className="input" value={v[k] || ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}
          </Field>
        ))}
      </div>
      <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" onClick={() => save()} loading={busy}>Save</Button></div>
    </Wrap>
  );
}

function TaxSettings() {
  const [v, setV, save, busy] = useSection('gst');
  return (
    <Card>
      <div className="stack">
        <Switch checked={v.registered} onChange={(x) => setV({ ...v, registered: x })} label="We are registered under GST" />
        <div className="alert info small">Leave this off until your GSTIN is issued. Documents then show amounts without GST, and invoices note that GST is not applicable. Once you switch it on, new invoices are titled TAX INVOICE and charge CGST + SGST within {useApp().settings.business.state}, or IGST for other states.</div>
        <div className="form-grid">
          <Field label="GSTIN"><input className="input" value={v.gstin || ''} onChange={(e) => setV({ ...v, gstin: e.target.value.toUpperCase() })} placeholder="33XXXXX0000X1Z5" maxLength={15} /></Field>
          <Field label="Default GST rate (%)"><select className="select" value={v.default_rate} onChange={(e) => setV({ ...v, default_rate: Number(e.target.value) })}>{[0, 5, 12, 18, 28].map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Default SAC code" hint="998314: IT design & development services."><input className="input" value={v.sac || ''} onChange={(e) => setV({ ...v, sac: e.target.value })} /></Field>
        </div>
        <Switch checked={v.show_note_when_unregistered} onChange={(x) => setV({ ...v, show_note_when_unregistered: x })} label="While unregistered, print “GST not applicable” on invoices and sale orders" />
        <div className="row" style={{ justifyContent: 'flex-end' }}><Button variant="primary" onClick={() => save()} loading={busy}>Save</Button></div>
      </div>
    </Card>
  );
}

function NumberingSettings() {
  const [v, setV, save, busy] = useSection('numbering');
  const fy = fyStartYear(new Date().toISOString());
  const rows = [['quotation', 'Quotation'], ['sale_order', 'Sale order'], ['invoice', 'Invoice'], ['payment_in', 'Payment in (receipt)'], ['payment_out', 'Payment out'], ['expense', 'Expense']];
  return (
    <Card>
      <div className="alert info mb16">Numbers follow your quotation’s format and restart at 001 every financial year (April to March), as GST rules expect for invoices. The next number is always one more than the highest used, so deleted numbers are not reused.</div>
      <div className="form-grid">
        <Field label="Company prefix" className="full" hint="Leave empty for no prefix."><input className="input" value={v.prefix} onChange={(e) => setV({ ...v, prefix: e.target.value.toUpperCase() })} style={{ maxWidth: 160 }} /></Field>
        {rows.map(([k, lbl]) => (
          <Field key={k} label={lbl} hint={`e.g. ${v.prefix ? v.prefix + '-' : ''}${v[k]}-${fy}-001`}>
            <input className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value.toUpperCase() })} />
          </Field>
        ))}
      </div>
      <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" onClick={() => save()} loading={busy}>Save</Button></div>
    </Card>
  );
}

function DocumentSettings() {
  const [d, setD, saveD, busyD] = useSection('documents');
  const [t, setT, saveT, busyT] = useSection('terms');
  const [a, setA, saveA] = useSection('automation');
  const [th, setTh, saveTh, busyTh] = useSection('thermal');
  return (
    <div className="stack">
      <Card title="Thermal receipt printer" sub="For a counter printer (58 mm or 80 mm roll). Adds a Thermal print button on invoices and receipts. PDF, WhatsApp and email stay exactly as they are.">
        <Switch checked={!!th.enabled} onChange={(x) => { const n = { ...th, enabled: x }; setTh(n); saveTh(n); }} label="I use a thermal printer" />
        {th.enabled && (
          <>
            <div className="form-grid mt16">
              <Field label="Paper width">
                <select className="select" value={th.width} onChange={(e) => setTh({ ...th, width: e.target.value })}>
                  <option value="80">80 mm (3 inch)</option><option value="58">58 mm (2 inch)</option>
                </select>
              </Field>
              <Field label="Footer line"><input className="input" value={th.footer || ''} onChange={(e) => setTh({ ...th, footer: e.target.value })} /></Field>
            </div>
            <div className="mt8"><Switch checked={!!th.show_qr} onChange={(x) => setTh({ ...th, show_qr: x })} label="Print the UPI QR code for the balance due" /></div>
            <div className="small muted mt8">In the print window choose the thermal printer, set margins to None and turn off headers and footers. The browser remembers it next time.</div>
            <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" onClick={() => saveTh()} loading={busyTh}>Save</Button></div>
          </>
        )}
      </Card>
      <Card title="Defaults">
        <div className="form-grid">
          <Field label="Quotation valid for (days)"><input className="input num" type="number" value={d.quotation_validity_days} onChange={(e) => setD({ ...d, quotation_validity_days: e.target.value })} /></Field>
          <Field label="Invoice due in (days)"><input className="input num" type="number" value={d.invoice_due_days} onChange={(e) => setD({ ...d, invoice_due_days: e.target.value })} /></Field>
        </div>
        <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" onClick={() => saveD()} loading={busyD}>Save</Button></div>
      </Card>
      <Card title="Default terms" sub="One term per line. Each new document starts with these; you can edit them per document.">
        <div className="form-grid">
          {[['quotation', 'Quotation'], ['sale_order', 'Sale order'], ['invoice', 'Invoice']].map(([k, lbl]) => (
            <Field key={k} label={lbl} className="full"><textarea className="textarea" rows={5} value={t[k] || ''} onChange={(e) => setT({ ...t, [k]: e.target.value })} /></Field>
          ))}
        </div>
        <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" onClick={() => saveT()} loading={busyT}>Save</Button></div>
      </Card>
      <Card title="Automation">
        <Switch checked={a.auto_draft_subscriptions} onChange={(x) => { const n = { ...a, auto_draft_subscriptions: x }; setA(n); saveA(n); }}
          label="Every morning, create draft invoices for subscriptions that are due" />
        <div className="small muted mt8">Drafts are never sent automatically. You review and send each one. This needs the daily schedule in the deployment guide.</div>
      </Card>
    </div>
  );
}

const MODULES = [
  ['lead_source', 'Lead sources'], ['client', 'Client industries'], ['service', 'Service categories'], ['task', 'Task categories'],
  ['expense', 'Expense categories'], ['payment_in', 'Payment in categories'], ['payment_out', 'Payment out categories'],
];

function Categories() {
  const { lookups, refresh } = useApp();
  const { toast, confirm } = useUi();
  const [edit, setEdit] = useState(null);
  const save = async () => {
    try {
      if (edit.id) await api.put(`/categories/${edit.id}`, edit); else await api.post('/categories', edit);
      toast('Category saved'); setEdit(null); refresh();
    } catch (e) { toast(e.message, 'error'); }
  };
  const del = async (c) => {
    if (!(await confirm({ title: `Delete “${c.name}”?`, message: 'Records using it become uncategorised.', confirmLabel: 'Delete', danger: true }))) return;
    await api.del(`/categories/${c.id}`); refresh();
  };
  return (
    <>
      <div className="alert info mb16">Add your own categories for any module. They appear in the dropdowns straight away.</div>
      <div className="grid g2">
        {MODULES.map(([m, title]) => (
          <Card key={m} title={title} actions={<Button size="sm" icon={Plus} onClick={() => setEdit({ module: m, name: '', color: '#2F80ED' })}>Add</Button>}>
            <div className="row wrap" style={{ gap: 8 }}>
              {lookups.categories.filter((c) => c.module === m).map((c) => (
                <span key={c.id} className="badge outline" style={{ padding: '4px 6px 4px 10px', gap: 6 }}>
                  <i style={{ width: 8, height: 8, borderRadius: 3, background: c.color, display: 'inline-block' }} />{c.name}
                  <button className="btn ghost sm icon" style={{ padding: 2 }} onClick={() => setEdit(c)} aria-label="Edit"><Pencil size={12} /></button>
                  <button className="btn ghost sm icon" style={{ padding: 2 }} onClick={() => del(c)} aria-label="Delete"><Trash2 size={12} /></button>
                </span>
              ))}
            </div>
          </Card>
        ))}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Edit category' : 'New category'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
          <div className="stack">
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <Field label="Colour"><ColorPicker value={edit.color} onChange={(c) => setEdit({ ...edit, color: c })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

const FIELD_MODULES = [['leads', 'Leads'], ['clients', 'Clients'], ['projects', 'Projects'], ['tasks', 'Tasks'], ['documents', 'Quotations / orders / invoices'],
  ['expenses', 'Expenses'], ['subscriptions', 'Subscriptions'], ['payments_in', 'Payment in'], ['payments_out', 'Payment out']];

function CustomFields() {
  const { lookups, refresh } = useApp();
  const { toast, confirm } = useUi();
  const [edit, setEdit] = useState(null);
  const save = async () => {
    try {
      if (edit.id) await api.put(`/custom_fields/${edit.id}`, edit); else await api.post('/custom_fields', edit);
      toast('Field saved'); setEdit(null); refresh();
    } catch (e) { toast(e.message, 'error'); }
  };
  const del = async (f) => {
    if (!(await confirm({ title: `Delete “${f.label}”?`, message: 'Values already entered stay stored but are hidden.', confirmLabel: 'Delete', danger: true }))) return;
    await api.del(`/custom_fields/${f.id}`); refresh();
  };
  return (
    <>
      <div className="row between mb16">
        <div className="alert info grow">Need to capture something extra, like “Domain name”, “Hosting renewal date” or “Instagram handle”? Add a field and it appears in that form.</div>
        <Button variant="primary" icon={Plus} onClick={() => setEdit({ module: 'leads', label: '', type: 'text', options: '', required: 0 })}>Add field</Button>
      </div>
      <Card pad={false}>
        <table className="tbl">
          <thead><tr><th>Field</th><th>Shown on</th><th>Type</th><th>Required</th><th /></tr></thead>
          <tbody>
            {lookups.custom_fields.map((f) => (
              <tr key={f.id}>
                <td className="cell-title">{f.label}{f.options ? <div className="cell-sub">{f.options}</div> : null}</td>
                <td>{FIELD_MODULES.find((m) => m[0] === f.module)?.[1]}</td>
                <td><Badge tone="outline">{f.type}</Badge></td>
                <td>{f.required ? 'Yes' : 'No'}</td>
                <td className="right nowrap"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(f)} /><Button size="sm" variant="ghost" icon={Trash2} onClick={() => del(f)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {lookups.custom_fields.length === 0 && <div className="empty">No custom fields yet.</div>}
      </Card>
      {edit && (
        <Modal title={edit.id ? 'Edit field' : 'New field'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
          <div className="stack">
            <Field label="Label"><input className="input" value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} autoFocus /></Field>
            <Field label="Show on"><select className="select" value={edit.module} onChange={(e) => setEdit({ ...edit, module: e.target.value })}>{FIELD_MODULES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Type"><select className="select" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>
              <option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="select">Dropdown</option><option value="textarea">Long text</option></select></Field>
            {edit.type === 'select' && <Field label="Options" hint="Separate with commas."><input className="input" value={edit.options || ''} onChange={(e) => setEdit({ ...edit, options: e.target.value })} /></Field>}
            <Switch checked={!!edit.required} onChange={(x) => setEdit({ ...edit, required: x ? 1 : 0 })} label="Required" />
          </div>
        </Modal>
      )}
    </>
  );
}

function UsersAdmin() {
  const { user: me, lookups, refresh, branches } = useApp();
  const { toast, confirm } = useUi();
  const { data, reload } = useFetch('/users');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  if (!data) return <Loading />;
  const save = async () => {
    setErr('');
    try {
      if (edit.id) await api.put(`/users/${edit.id}`, edit); else await api.post('/users', edit);
      toast('User saved'); setEdit(null); reload(); refresh();
    } catch (e) { setErr(e.message); }
  };
  const del = async (u) => {
    if (!(await confirm({ title: `Remove ${u.name}?`, message: 'They will no longer be able to sign in.', confirmLabel: 'Remove', danger: true }))) return;
    try { await api.del(`/users/${u.id}`); reload(); refresh(); } catch (e) { toast(e.message, 'error'); }
  };
  const ROLES = { admin: 'Everything, including settings and users', staff: 'Leads, clients, projects, billing; no settings', client: 'Client portal only: their projects, documents and payments' };
  return (
    <>
      <div className="row between mb16">
        <div className="alert info grow">Add staff when you hire. Client logins can also be created from a client’s page.</div>
        <Button variant="primary" icon={Plus} onClick={() => setEdit({ role: 'staff', name: '', email: '', password: '', active: true })}>Add user</Button>
      </div>
      <Card pad={false}>
        <table className="tbl">
          <thead><tr><th>User</th><th>Role</th><th>Last sign-in</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.id}>
                <td><div className="row"><Avatar name={u.name} /><div><div className="cell-title">{u.name}{u.id === me.id ? ' (you)' : ''}</div><div className="cell-sub">{u.email}{u.client_name ? ` · ${u.client_name}` : ''}{u.branch_name ? ` · ${u.branch_name}` : ''}</div></div></div></td>
                <td><Badge tone={u.role === 'admin' ? 'navy' : u.role === 'staff' ? 'blue' : 'violet'}>{label(u.role)}</Badge></td>
                <td className="small muted">{u.last_login_at ? shortDate(u.last_login_at) : 'Never'}</td>
                <td>{u.active ? <Badge tone="green" dot>Active</Badge> : <Badge dot>Disabled</Badge>}</td>
                <td className="right nowrap"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit({ ...u, password: '', active: !!u.active })} />{u.id !== me.id && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => del(u)} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {edit && (
        <Modal title={edit.id ? `Edit ${edit.name}` : 'Add user'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
          <div className="stack">
            {err && <div className="alert error">{err}</div>}
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Email"><input className="input" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Role" hint={ROLES[edit.role]}>
              <select className="select" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })} disabled={edit.id === me.id}>
                <option value="admin">Admin</option><option value="staff">Staff</option><option value="client">Client</option>
              </select>
            </Field>
            {edit.role === 'client' && <Field label="Client"><select className="select" value={edit.client_id || ''} onChange={(e) => setEdit({ ...edit, client_id: e.target.value })}>
              <option value="">Select…</option>{lookups.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
            {edit.role === 'staff' && branches.length > 0 && (
              <Field label="Branch" hint="A branch login sees and creates only that branch's leads, projects, documents, payments and expenses. Its documents carry the branch address and WhatsApp number.">
                <select className="select" value={edit.branch_id || ''} onChange={(e) => setEdit({ ...edit, branch_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">All branches (main office)</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
            )}
            <Field label={edit.id ? 'New password (leave empty to keep)' : 'Password'} hint="At least 8 characters."><input className="input" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>
            {edit.id !== me.id && <Switch checked={edit.active} onChange={(x) => setEdit({ ...edit, active: x })} label="Can sign in" />}
          </div>
        </Modal>
      )}
    </>
  );
}

const BRANCH_FIELDS = [
  ['name', 'Branch name', true], ['code', 'Code for numbering (e.g. HSR)'], ['address', 'Address line', false, true], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code'],
  ['phone', 'Phone'], ['whatsapp', 'WhatsApp number'], ['email', 'Email'], ['gstin', 'GSTIN (if registered separately)'],
  ['upi_id', 'UPI ID (leave empty to use main)'], ['account_name', 'Bank account name'], ['bank_name', 'Bank name'], ['account_no', 'Account number'], ['ifsc', 'IFSC'],
];

function Branches() {
  const { branches, refresh } = useApp();
  const { toast, confirm } = useUi();
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    try {
      if (edit.id) await api.put(`/branches/${edit.id}`, edit); else await api.post('/branches', edit);
      toast('Branch saved'); setEdit(null); refresh();
    } catch (e) { setErr(e.message); }
  };
  const del = async (b) => {
    if (!(await confirm({ title: `Delete ${b.name}?`, message: 'Its documents and users move back to the main office. To keep history tidy, you can mark it inactive instead.', confirmLabel: 'Delete', danger: true }))) return;
    try { await api.del(`/branches/${b.id}`); refresh(); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <>
      <div className="row between mb16">
        <div className="alert info grow">Only needed when you open a branch or franchise. Each branch can have its own address, WhatsApp number, GSTIN, bank/UPI and numbering (WS-HSR-INV-2026-001). Until you add one, nothing changes.</div>
        <Button variant="primary" icon={Plus} onClick={() => setEdit({ name: '', kind: 'branch', active: true })}>Add branch</Button>
      </div>
      {branches.length === 0 ? <Card><div className="small muted">No branches yet. Everything belongs to the main office.</div></Card> : (
        <Card pad={false}>
          <table className="tbl">
            <thead><tr><th>Branch</th><th>Type</th><th>WhatsApp</th><th>Code</th><th>Status</th><th /></tr></thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.id}>
                  <td><div className="cell-title">{b.name}</div><div className="cell-sub">{[b.city, b.state].filter(Boolean).join(', ')}</div></td>
                  <td>{b.kind === 'franchise' ? <Badge tone="violet">Franchise</Badge> : <Badge tone="blue">Branch</Badge>}</td>
                  <td className="small">{b.whatsapp || b.phone || '—'}</td>
                  <td className="mono small">{b.code || '—'}</td>
                  <td>{b.active ? <Badge tone="green" dot>Active</Badge> : <Badge dot>Inactive</Badge>}</td>
                  <td className="right nowrap"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit({ ...b, active: !!b.active })} /><Button size="sm" variant="ghost" icon={Trash2} onClick={() => del(b)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {edit && (
        <Modal wide title={edit.id ? `Edit ${edit.name}` : 'Add branch'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
          <div className="stack">
            {err && <div className="alert error">{err}</div>}
            <div className="form-grid">
              <Field label="Type">
                <select className="select" value={edit.kind || 'branch'} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>
                  <option value="branch">Own branch</option><option value="franchise">Franchise</option>
                </select>
              </Field>
              {BRANCH_FIELDS.map(([k, l, req, full]) => (
                <Field key={k} label={l} required={req} className={full ? 'full' : undefined}>
                  <input className="input" value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} />
                </Field>
              ))}
            </div>
            <Switch checked={edit.active} onChange={(x) => setEdit({ ...edit, active: x })} label="Active" />
            <div className="small muted">Empty fields use the main office details. The code only affects new documents; existing numbers never change.</div>
          </div>
        </Modal>
      )}
    </>
  );
}

function PortalSettings() {
  const [v, setV, save, busy] = useSection('portal');
  return (
    <Card>
      <div className="stack">
        <Switch checked={v.enabled} onChange={(x) => setV({ ...v, enabled: x })} label="Client portal is open" />
        <div className="alert info small">Clients sign in at this same address with the login you create on their client page. They can only get in while they have a project that is planning, active or on hold, and they only ever see their own records.</div>
        <Switch checked={v.show_tasks} onChange={(x) => setV({ ...v, show_tasks: x })} label="Show project tasks and timeline (only tasks marked visible to client)" />
        <Switch checked={v.show_documents} onChange={(x) => setV({ ...v, show_documents: x })} label="Show quotations, sale orders and invoices (drafts are never shown)" />
        <div className="row" style={{ justifyContent: 'flex-end' }}><Button variant="primary" onClick={() => save()} loading={busy}>Save</Button></div>
      </div>
    </Card>
  );
}

function DemoData() {
  const { toast, confirm } = useUi();
  const { refresh } = useApp();
  const { data, setData } = useFetch('/admin/demo');
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const clear = async () => {
    if (!(await confirm({ title: 'Clear all demo data?', message: `This deletes the ${data.total} demo records (sample clients, leads, projects, tasks, documents, payments, expenses and subscriptions). Anything you entered yourself, your settings, services and categories stay.`, confirmLabel: 'Clear demo data', danger: true }))) return;
    setBusy(true);
    try { setData(await api.post('/admin/demo/clear')); await refresh(); toast('Demo data cleared. You are ready to go live.'); } finally { setBusy(false); }
  };
  const load = async () => {
    setBusy(true);
    try { setData(await api.post('/admin/demo/load')); await refresh(); toast('Demo data loaded'); } finally { setBusy(false); }
  };
  const labels = { clients: 'Clients', leads: 'Leads', lead_activities: 'Lead notes', projects: 'Projects', tasks: 'Tasks', documents: 'Documents', payments: 'Payments', expenses: 'Expenses', subscriptions: 'Subscriptions' };
  return (
    <Card title="Demo data" sub="Sample records to try the app. Each one is tagged as demo, so clearing never touches your real entries.">
      <div className="grid g3" style={{ gap: 10 }}>
        {Object.entries(labels).map(([k, l]) => (
          <div key={k} className="card" style={{ padding: '10px 14px', boxShadow: 'none' }}><div className="tiny muted">{l}</div><div className="strong" style={{ fontSize: 18 }}>{data[k] || 0}</div></div>
        ))}
      </div>
      <div className="row mt24" style={{ gap: 10 }}>
        {data.total > 0
          ? <Button variant="danger solid" icon={Trash2} onClick={clear} loading={busy}>Clear all demo data</Button>
          : <Button icon={Database} onClick={load} loading={busy}>Load demo data</Button>}
        <span className="small muted">{data.total > 0 ? `${data.total} demo records in use.` : 'No demo data. The app holds only your own records.'}</span>
      </div>
    </Card>
  );
}

function SendingSettings() {
  const [status] = useSendingStatus(60000);
  return (
    <div className="stack">
      <div className="alert info"><Share2 /><div><b>WhatsApp and other apps:</b> Send → Share via app opens your phone's or laptop's share menu with the PDF attached. Pick WhatsApp, WhatsApp Business, Gmail or any app. Nothing to set up.</div></div>
      <Card title="Email" sub="PDFs are attached to the email.">
        {status && !status.email.configured && <div className="alert warn mb16"><AlertTriangle /><div>Email sending needs the <b>RESEND_API_KEY</b> secret in Cloudflare. See the README under “Email sending”.</div></div>}
        {status?.email.configured && <div className="alert info mb16">Email sending is set up.</div>}
        <SectionForm section="email" fields={[['from_name', 'From name'], ['from_address', 'From address (must be on a domain verified in Resend)'], ['reply_to', 'Replies go to', true]]} bare />
      </Card>
      <Card title="Message templates" sub="Pre-filled in the Send window, where you can still edit them. Placeholders: {client} {number} {total} {balance} {due_date} {valid_until} {delivery} {payment_details} {owner} {phone}. A line is left out when its details are empty.">
        <SectionForm section="share" bare fields={[
          ['wa_invoice', 'Share message: invoice', true, 'textarea'], ['wa_quotation', 'Share message: quotation', true, 'textarea'],
          ['wa_sale_order', 'Share message: sale order', true, 'textarea'], ['wa_receipt', 'Share message: payment receipt', true, 'textarea'],
          ['email_subject', 'Email subject', true], ['email_body', 'Email message', true, 'textarea'],
        ]} />
      </Card>
    </div>
  );
}
