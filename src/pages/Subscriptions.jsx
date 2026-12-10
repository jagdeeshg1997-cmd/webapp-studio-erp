import { useState } from 'react';
import { Plus, Repeat, Receipt, Pause, Play, AlertTriangle } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, shortDate, todayISO, relDays, addDays } from '../lib/format.js';
import { Button, Card, Loading, Empty, StatusBadge, Tabs, useUi, Field, Drawer } from '../components/ui.jsx';
import { CustomFieldInputs } from '../components/FormDrawer.jsx';
import { Trash2 } from 'lucide-react';

function SubForm({ initial, onClose, onSaved }) {
  const { lookups } = useApp();
  const { toast, confirm } = useUi();
  const [f, setF] = useState({ billing_cycle: 1, min_months: 3, status: 'active', start_date: todayISO(), extra: {}, ...initial });
  const [err, setErr] = useState('');
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const monthly = lookups.services.filter((s) => s.kind === 'monthly');
  const pick = (id) => {
    const s = lookups.services.find((x) => x.id === Number(id));
    setF((x) => ({ ...x, service_id: id, name: s?.name || x.name, amount: s?.price ?? x.amount, market_price: s?.market_price ?? x.market_price }));
  };
  const save = async (e) => {
    e.preventDefault();
    try {
      const body = { ...f, next_due_date: f.next_due_date || f.start_date };
      if (f.id) await api.put(`/subscriptions/${f.id}`, body); else await api.post('/subscriptions', body);
      toast('Subscription saved'); onSaved(); onClose();
    } catch (x) { setErr(x.message); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete subscription?', message: 'Invoices already created stay. Consider cancelling instead to keep history.', confirmLabel: 'Delete', danger: true }))) return;
    await api.del(`/subscriptions/${f.id}`); onSaved(); onClose();
  };
  return (
    <Drawer title={f.id ? 'Edit subscription' : 'New monthly subscription'} onClose={onClose}
      footer={<>{f.id && <Button variant="danger" icon={Trash2} className="left" onClick={remove}>Delete</Button>}<Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="sub-form">Save</Button></>}>
      <form id="sub-form" className="form-grid" onSubmit={save}>
        {err && <div className="alert error full">{err}</div>}
        <Field label="Client" required className="full">
          <select className="select" value={f.client_id || ''} onChange={(e) => set('client_id', e.target.value)} required>
            <option value="">Select client…</option>{lookups.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Service" className="full">
          <select className="select" value={f.service_id || ''} onChange={(e) => pick(e.target.value)}>
            <option value="">Custom…</option>{monthly.map((s) => <option key={s.id} value={s.id}>{s.name} · {money(s.price)}/mo</option>)}
          </select>
        </Field>
        <Field label="Name on invoice" required className="full"><input className="input" value={f.name || ''} onChange={(e) => set('name', e.target.value)} required /></Field>
        <Field label="Price per month (₹)" required><input className="input num" type="number" value={f.amount ?? ''} onChange={(e) => set('amount', e.target.value)} required /></Field>
        <Field label="Market price (₹)" hint="Shown struck-through, like your quotation."><input className="input num" type="number" value={f.market_price ?? ''} onChange={(e) => set('market_price', e.target.value)} /></Field>
        <Field label="Bill every"><select className="select" value={f.billing_cycle} onChange={(e) => set('billing_cycle', Number(e.target.value))}>
          <option value={1}>1 month</option><option value={3}>3 months</option><option value={6}>6 months</option><option value={12}>12 months</option></select></Field>
        <Field label="Minimum months"><input className="input num" type="number" min="0" value={f.min_months} onChange={(e) => set('min_months', e.target.value)} /></Field>
        <Field label="Start date" required><input className="input" type="date" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} required /></Field>
        <Field label="Next bill date" hint="Billed in advance on this date."><input className="input" type="date" value={f.next_due_date || f.start_date} onChange={(e) => set('next_due_date', e.target.value)} /></Field>
        <Field label="Status"><select className="select" value={f.status} onChange={(e) => set('status', e.target.value)}>
          <option value="active">Active</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option></select></Field>
        <Field label="Notes" className="full"><textarea className="textarea" value={f.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
        <CustomFieldInputs module="subscriptions" extra={f.extra || {}} onChange={(x) => set('extra', x)} />
      </form>
    </Drawer>
  );
}

export default function Subscriptions({ query }) {
  const { toast, confirm } = useUi();
  const { data, reload } = useFetch('/subscriptions');
  const [tab, setTab] = useState('active');
  const [editing, setEditing] = useState(query?.new ? { client_id: query.client || '' } : null);
  if (!data) return <Loading />;
  const t0 = todayISO();
  const active = data.filter((s) => s.status === 'active');
  const due = active.filter((s) => s.next_due_date <= t0);
  const soon = active.filter((s) => s.next_due_date > t0 && s.next_due_date <= addDays(t0, 7));
  const rows = data.filter((s) => tab === 'all' || s.status === tab);
  const bill = async (s) => {
    try { const r = await api.post(`/subscriptions/${s.id}/invoice`); toast(`Invoice created for ${s.client_name}`); go(`/doc/${r.id}`); } catch (e) { toast(e.message, 'error'); }
  };
  const billAll = async () => {
    if (!(await confirm({ title: `Create ${due.length} invoice${due.length > 1 ? 's' : ''}?`, message: 'Draft invoices are created for every subscription that is due. Nothing is sent to clients until you send each one.', confirmLabel: 'Create invoices' }))) return;
    const r = await api.post('/subscriptions/bill-due');
    toast(`${r.created} invoice${r.created === 1 ? '' : 's'} created`);
    reload();
    go('/invoices?state=draft');
  };
  const toggle = async (s) => { await api.put(`/subscriptions/${s.id}`, { status: s.status === 'active' ? 'paused' : 'active' }); reload(); };
  return (
    <>
      <div className="page-head">
        <div><h1>Monthly subscriptions</h1><p>Recurring services such as Website SEO and GMB SEO, billed in advance</p></div>
        <div className="page-actions">
          {due.length > 0 && <Button icon={Receipt} onClick={billAll}>Bill {due.length} due</Button>}
          <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add subscription</Button>
        </div>
      </div>
      <div className="grid g4 mb16">
        <div className="card stat hero"><div className="label">Monthly recurring revenue</div><div className="value">{money(active.reduce((a, s) => a + s.amount, 0))}</div><div className="foot">{active.length} active</div></div>
        <div className="card stat"><div className="label">Due now</div><div className="value" style={{ color: due.length ? 'var(--red)' : undefined }}>{due.length}</div><div className="foot">{money(due.reduce((a, s) => a + s.amount * s.billing_cycle, 0))} to bill</div></div>
        <div className="card stat"><div className="label">Due in 7 days</div><div className="value">{soon.length}</div><div className="foot">{money(soon.reduce((a, s) => a + s.amount * s.billing_cycle, 0))}</div></div>
        <div className="card stat"><div className="label">Client savings / month</div><div className="value">{money(active.reduce((a, s) => a + Math.max(0, s.market_price - s.amount), 0))}</div><div className="foot">vs market prices</div></div>
      </div>
      {due.length > 0 && <div className="alert warn mb16"><AlertTriangle />{due.length} subscription{due.length > 1 ? 's are' : ' is'} due for billing. Use “Bill” to create the invoice, then send it.</div>}
      <Card pad={false}>
        <div className="toolbar"><Tabs value={tab} onChange={setTab} items={['active', 'paused', 'cancelled', 'all'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1), count: s === 'all' ? data.length : data.filter((x) => x.status === s).length }))} /></div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Client</th><th>Service</th><th className="num">Per month</th><th>Cycle</th><th>Next bill</th><th>Invoices</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((s) => {
                const late = s.status === 'active' && s.next_due_date <= t0;
                return (
                  <tr key={s.id} className="click" onClick={() => setEditing(s)}>
                    <td><div className="cell-title">{s.client_name}</div><div className="cell-sub">since {shortDate(s.start_date)}</div></td>
                    <td>{s.name}</td>
                    <td className="num"><div className="strong">{money(s.amount)}</div>{s.market_price > s.amount && <div className="cell-sub" style={{ textDecoration: 'line-through' }}>{money(s.market_price)}</div>}</td>
                    <td className="small">{s.billing_cycle === 1 ? 'Monthly' : `Every ${s.billing_cycle} months`}</td>
                    <td className={late ? 'overdue small' : 'small'}>{shortDate(s.next_due_date)}<div className="cell-sub">{relDays(s.next_due_date)}</div></td>
                    <td className="small muted">{s.invoices_count}</td>
                    <td><StatusBadge status={s.status} /></td>
                    <td className="nowrap" onClick={(e) => e.stopPropagation()}>
                      {s.status === 'active' && <Button size="sm" variant={late ? 'primary' : ''} icon={Receipt} onClick={() => bill(s)}>Bill</Button>}{' '}
                      {s.status !== 'cancelled' && <Button size="sm" variant="ghost" icon={s.status === 'active' ? Pause : Play} onClick={() => toggle(s)} aria-label={s.status === 'active' ? 'Pause' : 'Resume'} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <Empty icon={Repeat} title="No subscriptions here">Add the monthly services your clients pay for.</Empty>}
        </div>
      </Card>
      {editing && <SubForm initial={editing} onClose={() => setEditing(null)} onSaved={reload} />}
    </>
  );
}
