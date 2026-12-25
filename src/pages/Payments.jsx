import { useMemo, useRef, useState } from 'react';
import { Plus, Search, ArrowDownLeft, ArrowUpRight, Download, Send, Pencil, Printer } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, shortDate, todayISO } from '../lib/format.js';
import { Button, Card, Loading, Empty, Badge, Drawer, Field, useUi } from '../components/ui.jsx';
import { CustomFieldInputs } from '../components/FormDrawer.jsx';
import { ReceiptSheet } from '../components/DocumentSheet.jsx';
import ShareDialog from '../components/ShareDialog.jsx';
import { ScaledSheet } from './Documents.jsx';
import { makePdf, downloadFile } from '../lib/pdf.js';
import { messageVars } from '../lib/template.js';
import { SendHistory } from '../components/Sending.jsx';
import { Trash2 } from 'lucide-react';

export const MODES = [{ value: 'upi', label: 'UPI' }, { value: 'bank', label: 'Bank transfer' }, { value: 'cash', label: 'Cash' }, { value: 'cheque', label: 'Cheque' }, { value: 'card', label: 'Card' }];

export function PaymentForm({ direction, initial = {}, onClose, onSaved }) {
  const { lookups, cats, refresh } = useApp();
  const { toast, confirm } = useUi();
  // Payments can be taken against an invoice, or as an advance against a confirmed sale order.
  const { data: allDocs } = useFetch(direction === 'in' ? '/documents' : null);
  const invoices = (allDocs || []).filter((d) => d.type === 'invoice' || (d.type === 'sale_order' && d.status === 'confirmed'));
  const [f, setF] = useState({ date: todayISO(), mode: 'upi', amount: '', extra: {}, ...initial });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const openInvoices = (invoices || []).filter((d) => (!f.client_id || d.client_id === Number(f.client_id))
    && (['unpaid', 'partial', 'overdue'].includes(d.state) || (d.type === 'sale_order' && d.balance > 0) || d.id === Number(f.document_id)));
  const pickInvoice = (id) => {
    const inv = (invoices || []).find((d) => d.id === Number(id));
    setF((s) => ({ ...s, document_id: id, client_id: inv?.client_id || s.client_id, amount: inv && !s.id ? Math.max(0, inv.balance) : s.amount }));
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const body = { ...f, direction };
      const r = f.id ? await api.put(`/payments/${f.id}`, body) : await api.post('/payments', body);
      toast(f.id ? 'Payment updated' : `${direction === 'in' ? 'Payment received' : 'Payment recorded'}: ${money(r.amount)}`);
      refresh();
      onSaved?.(r);
      onClose();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this payment?', message: 'Any invoice it was linked to will show the amount as unpaid again.', confirmLabel: 'Delete', danger: true }))) return;
    await api.del(`/payments/${f.id}`);
    toast('Payment deleted');
    onSaved?.(null);
    onClose();
  };
  return (
    <Drawer title={f.id ? `Edit ${f.number}` : direction === 'in' ? 'Record payment in' : 'Record payment out'} onClose={onClose}
      footer={<>
        {f.id && <Button variant="danger" icon={Trash2} className="left" onClick={remove}>Delete</Button>}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" form="pay-form" loading={busy}>Save</Button>
      </>}>
      <form id="pay-form" className="form-grid" onSubmit={save}>
        {err && <div className="alert error full">{err}</div>}
        {direction === 'in' ? (
          <>
            <Field label="Client" required className="full">
              <select className="select" value={f.client_id || ''} onChange={(e) => setF({ ...f, client_id: e.target.value, document_id: '', project_id: '' })} required>
                <option value="">Select client…</option>
                {lookups.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Against invoice / sale order" className="full" hint="Leave empty for an on-account payment.">
              <select className="select" value={f.document_id || ''} onChange={(e) => pickInvoice(e.target.value)}>
                <option value="">No invoice (advance)</option>
                {openInvoices.map((d) => <option key={d.id} value={d.id}>{d.number} · {d.client_name} · balance {money(d.balance)}</option>)}
              </select>
            </Field>
          </>
        ) : (
          <Field label="Paid to" required className="full"><input className="input" value={f.party || ''} onChange={(e) => set('party', e.target.value)} required placeholder="Vendor, freelancer, person…" /></Field>
        )}
        <Field label="Amount (₹)" required><input className="input num" type="number" min="0" step="any" value={f.amount} onChange={(e) => set('amount', e.target.value)} required autoFocus /></Field>
        <Field label="Date" required><input className="input" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} required /></Field>
        <Field label="Mode"><select className="select" value={f.mode} onChange={(e) => set('mode', e.target.value)}>{MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></Field>
        <Field label="Reference / UTR"><input className="input" value={f.reference || ''} onChange={(e) => set('reference', e.target.value)} /></Field>
        <Field label="Category" className="full">
          <select className="select" value={f.category_id || ''} onChange={(e) => set('category_id', e.target.value)}>
            <option value="">No category</option>
            {cats(direction === 'in' ? 'payment_in' : 'payment_out').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {!f.document_id && (
          <Field label="Project (optional)" className="full">
            <select className="select" value={f.project_id || ''} onChange={(e) => set('project_id', e.target.value)}>
              <option value="">No project</option>
              {lookups.projects.filter((p) => direction === 'out' || !f.client_id || p.client_id === Number(f.client_id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Notes" className="full"><textarea className="textarea" value={f.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
        <CustomFieldInputs module={direction === 'in' ? 'payments_in' : 'payments_out'} extra={f.extra || {}} onChange={(x) => set('extra', x)} />
      </form>
    </Drawer>
  );
}

export function Payments({ direction, query }) {
  const { data, reload } = useFetch(`/payments?direction=${direction}`);
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  const [editing, setEditing] = useState(query?.new ? {} : null);
  const rows = useMemo(() => (data || []).filter((p) => (!month || p.date.startsWith(month))
    && `${p.number} ${p.client_name || ''} ${p.party || ''} ${p.reference || ''} ${p.document_number || ''}`.toLowerCase().includes(q.toLowerCase())), [data, q, month]);
  if (!data) return <Loading />;
  const isIn = direction === 'in';
  const total = rows.reduce((a, p) => a + p.amount, 0);
  const months = [...new Set(data.map((p) => p.date.slice(0, 7)))].sort().reverse();
  return (
    <>
      <div className="page-head">
        <div><h1>{isIn ? 'Payment In' : 'Payment Out'}</h1><p>{isIn ? 'Money received from clients' : 'Money paid to vendors, freelancers and others'} · {money(total)} shown</p></div>
        <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>{isIn ? 'Receive payment' : 'Make payment'}</Button>
      </div>
      <Card pad={false}>
        <div className="toolbar">
          <div className="search" style={{ maxWidth: 280 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" /></div>
          <select className="select" style={{ width: 170 }} value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">All months</option>
            {months.map((m) => <option key={m} value={m}>{new Date(m + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</option>)}
          </select>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Number</th><th>Date</th><th>{isIn ? 'Client' : 'Paid to'}</th>{isIn && <th>Invoice</th>}<th>Mode</th><th>Category</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="click" onClick={() => (isIn ? go(`/receipt/${p.id}`) : setEditing(p))}>
                  <td className="cell-title">{p.number}</td>
                  <td className="muted">{shortDate(p.date)}</td>
                  <td>{isIn ? p.client_name : p.party}</td>
                  {isIn && <td>{p.document_number ? <a href={`#/doc/${p.document_id}`} onClick={(e) => e.stopPropagation()}>{p.document_number}</a> : <Badge>Advance</Badge>}</td>}
                  <td><Badge tone="outline">{MODES.find((m) => m.value === p.mode)?.label || p.mode}</Badge></td>
                  <td>{p.category_name && <span className="chip"><i style={{ background: p.category_color }} />{p.category_name}</span>}</td>
                  <td className="num strong" style={{ color: isIn ? 'var(--green)' : undefined }}>{isIn ? '+' : '−'}{money(p.amount)}</td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && <tfoot><tr><td colSpan={isIn ? 6 : 5}>Total</td><td className="num">{money(total)}</td></tr></tfoot>}
          </table>
          {rows.length === 0 && <Empty icon={isIn ? ArrowDownLeft : ArrowUpRight} title="No payments yet" />}
        </div>
      </Card>
      {editing && <PaymentForm direction={direction} initial={editing} onClose={() => setEditing(null)} onSaved={reload} />}
    </>
  );
}

export function ReceiptView({ id }) {
  const { settings } = useApp();
  const { toast } = useUi();
  const { data: p, reload } = useFetch(`/payments/${id}`);
  const { data: client } = useFetch(p?.client_id ? `/clients/${p.client_id}` : null, [p?.client_id]);
  const [editing, setEditing] = useState(false);
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sentKey, setSentKey] = useState(0);
  const ref = useRef(null);
  if (!p) return <Loading />;
  const payment = { ...p, client };
  const download = async () => {
    setBusy(true);
    try { downloadFile(await makePdf(ref.current, `${p.number}.pdf`)); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="crumbs"><a href="#/payments-in">Payment In</a> / <span>{p.number}</span></div>
      <div className="page-head">
        <div><h1>Receipt {p.number}</h1><p>{p.client_name} · {money(p.amount)} · {shortDate(p.date)}</p></div>
        <div className="page-actions">
          <Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
          <Button icon={Download} onClick={download} loading={busy}>PDF</Button>
          <Button icon={Printer} onClick={() => window.print()} className="hide-sm">Print</Button>
          <Button variant="primary" icon={Send} onClick={() => setShare(true)}>Send receipt</Button>
        </div>
      </div>
      <div className="doc-layout">
        <div className="doc-stage"><div className="doc-fit"><ScaledSheet><ReceiptSheet payment={payment} settings={settings} /></ScaledSheet></div></div>
        <div className="stack"><SendHistory refType="receipt" refId={p.id} reloadKey={sentKey} /></div>
      </div>
      <div className="print-area" style={{ position: 'fixed', left: -10000, top: 0 }} aria-hidden><div ref={ref}><ReceiptSheet payment={payment} settings={settings} /></div></div>
      {share && <ShareDialog refType="receipt" refId={p.id} type="receipt" number={p.number} client={client}
        vars={messageVars({ payment: p, client, settings })} getElement={() => ref.current} settings={settings}
        onSent={() => setSentKey((k) => k + 1)} onClose={() => setShare(false)} />}
      {editing && <PaymentForm direction="in" initial={p} onClose={() => setEditing(false)} onSaved={(x) => (x ? reload() : go('/payments-in'))} />}
    </>
  );
}
