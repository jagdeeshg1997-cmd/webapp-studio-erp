// Project page: billing from quotation to follow-up, transactions, and purchases & expenses.
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BellRing, CalendarClock, ChevronRight, IndianRupee, Link2, Plus, Wallet } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, go } from '../lib/store.jsx';
import { money, shortDate, todayISO, addDays, daysBetween } from '../lib/format.js';
import { time12 } from '../lib/commitments.js';
import { DOC_LABELS } from '../../shared/calc.js';
import { PaymentForm, MODES } from '../pages/Payments.jsx';
import { expenseSchema } from '../pages/Expenses.jsx';
import { CommitmentForm, useCommitments, useCommitmentActions } from './Commitments.jsx';
import { FormDrawer } from './FormDrawer.jsx';
import { Button, Card, StatusBadge, useUi } from './ui.jsx';

const DEAD = ['cancelled', 'declined'];
const sum = (rows, k = 'amount') => rows.reduce((a, r) => a + (r[k] || 0), 0);

/** The figures at the top of the page and the list of what is still to be collected. */
export function projectMoney({ documents, payments, expenses }) {
  const invoices = documents.filter((d) => d.type === 'invoice' && !['draft', 'cancelled'].includes(d.state));
  const orders = documents.filter((d) => d.type === 'sale_order' && d.status === 'confirmed');
  const dues = [...invoices, ...orders].filter((d) => d.balance > 0.5).sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'));
  const received = payments.filter((p) => p.direction === 'in');
  const advance = sum(received.filter((p) => !p.document_id)); // not matched to an invoice yet
  return {
    dues,
    invoiced: sum(invoices, 'total'),
    received: sum(received),
    advance,
    toCollect: Math.max(0, sum(dues, 'balance') - advance),
    overdue: sum(dues.filter((d) => d.state === 'overdue'), 'balance'),
    // A payment out that settles a recorded expense is not counted twice.
    spent: sum(expenses) + sum(payments.filter((p) => p.direction === 'out' && !p.expense_id)),
  };
}

function Step({ title, onAdd, addLabel, children }) {
  return (
    <div className="bill-step">
      <div className="bill-head"><h4>{title}</h4>{onAdd && <Button size="sm" variant="ghost" icon={Plus} onClick={onAdd} aria-label={addLabel} title={addLabel} />}</div>
      {children}
    </div>
  );
}

const DocRow = ({ d }) => (
  <button type="button" className={`bill-doc ${DEAD.includes(d.state) ? 'dead' : ''}`} onClick={() => go(`/doc/${d.id}`)}>
    <span className="row between"><span className="cell-title">{d.number}</span><span className="mono strong">{money(d.total)}</span></span>
    <span className="row between"><span className="small muted">{shortDate(d.date)}</span><StatusBadge status={d.state} /></span>
  </button>
);

export function Billing({ project: p, page, dues, onChanged, onAddClient }) {
  const { toast } = useUi();
  const { open } = useCommitments();
  const { setStatus } = useCommitmentActions();
  const [paying, setPaying] = useState(null);
  const [follow, setFollow] = useState(null);
  const [busy, setBusy] = useState(null);
  const docs = page.documents;
  const of = (type) => docs.filter((d) => d.type === type);
  const next = (d) => docs.some((x) => x.source_id === d.id && !DEAD.includes(x.state));
  const quotes = of('quotation').filter((d) => !DEAD.includes(d.state) && !next(d));
  const orders = of('sale_order').filter((d) => !DEAD.includes(d.state) && d.status !== 'invoiced' && !next(d));
  const follows = open.filter((c) => c.project_id === p.id);
  const create = (type) => go(`/doc/new?type=${type}&client=${p.client_id}&project=${p.id}`);
  const convert = async (d, to) => {
    setBusy(d.id);
    try {
      const r = await api.post(`/documents/${d.id}/convert`, { to });
      toast(`${DOC_LABELS[to]} created`);
      go(`/doc/${r.id}/edit`);
    } catch (e) { toast(e.message, 'error'); setBusy(null); }
  };
  const link = async (id) => {
    try { await api.post(`/projects/${p.id}/link`, { document_id: id }); toast('Added to this project'); } catch (e) { toast(e.message, 'error'); }
    onChanged();
  };
  if (!p.client_id && !docs.length) {
    return <Card className="mb16" title="Billing"><div className="row between wrap"><span className="small muted">Choose a client for this project to start a quotation, sale order or invoice.</span><Button size="sm" onClick={onAddClient}>Choose client</Button></div></Card>;
  }
  const add = (type) => (p.client_id ? () => create(type) : undefined);
  const today = todayISO();
  const newFollow = () => {
    const d = dues[0];
    const date = d?.due_date && d.due_date > today ? d.due_date : addDays(today, 1);
    setFollow({ kind: 'payment', title: d ? `Payment of ${money(d.balance)} for ${d.number}` : '', client_id: p.client_id, contact: p.client_name || '', project_id: p.id, date });
  };
  return (
    <Card className="mb16" title="Billing" actions={page.unlinked.length > 0 && (
      <select className="select link-doc" value="" onChange={(e) => link(Number(e.target.value))} aria-label="Add an existing document to this project">
        <option value="">Add existing document…</option>
        {page.unlinked.map((d) => <option key={d.id} value={d.id}>{DOC_LABELS[d.type]} {d.number} · {money(d.total)}</option>)}
      </select>)}>
      <div className="bill">
        <Step title="Quotation" onAdd={add('quotation')} addLabel="New quotation">
          {of('quotation').map((d) => <DocRow key={d.id} d={d} />)}
          {!of('quotation').length && <p className="small muted">No quotation yet.</p>}
        </Step>
        <Step title="Sale order" onAdd={add('sale_order')} addLabel="New sale order">
          {of('sale_order').map((d) => <DocRow key={d.id} d={d} />)}
          {quotes.map((d) => <Button key={d.id} size="sm" loading={busy === d.id} onClick={() => convert(d, 'sale_order')}>Make from {d.number}</Button>)}
          {!of('sale_order').length && !quotes.length && <p className="small muted">No sale order yet.</p>}
        </Step>
        <Step title="Invoice" onAdd={add('invoice')} addLabel="New invoice">
          {of('invoice').map((d) => <DocRow key={d.id} d={d} />)}
          {orders.map((d) => <Button key={d.id} size="sm" loading={busy === d.id} onClick={() => convert(d, 'invoice')}>Make from {d.number}</Button>)}
          {!of('invoice').length && !orders.length && <p className="small muted">No invoice yet.</p>}
        </Step>
        <Step title="Follow up">
          {dues.map((d) => {
            const days = d.due_date ? daysBetween(today, d.due_date) : null;
            const text = d.type === 'sale_order' ? 'Balance on order' : days === null ? 'No due date' : days < 0 ? `Overdue by ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'Due today' : `Due ${shortDate(d.due_date)}`;
            const late = d.type === 'invoice' && days !== null && days < 0;
            return (
              <div key={d.id} className="bill-due">
                <div className="grow"><div className="strong mono">{money(d.balance)}</div><div className={`small ${late ? 'overdue' : 'muted'}`}>{d.number} · {text}</div></div>
                <Button size="sm" icon={IndianRupee} onClick={() => setPaying(d)}>Record</Button>
              </div>
            );
          })}
          {follows.map((c) => (
            <div key={c.id} className="bill-due">
              <button type="button" className="bill-follow grow" onClick={() => setFollow(c)}><CalendarClock size={15} /><span><span className="cell-title">{c.title}</span><span className={`small ${c.late ? 'overdue' : 'muted'}`}>{shortDate(c.date)}{c.time ? `, ${time12(c.time)}` : ''}</span></span></button>
              <Button size="sm" onClick={() => setStatus(c, 'done')}>Done</Button>
            </div>
          ))}
          {!dues.length && !follows.length && <p className="small muted">{of('invoice').some((d) => d.state === 'paid') ? 'Everything billed is paid.' : 'Nothing to follow up yet.'}</p>}
          <Button size="sm" icon={BellRing} onClick={newFollow}>Set follow-up</Button>
        </Step>
      </div>
      {paying && <PaymentForm direction="in" initial={{ document_id: paying.id, client_id: paying.client_id, amount: Math.max(0, paying.balance), category_id: '' }} onClose={() => setPaying(null)} onSaved={onChanged} />}
      {follow && <CommitmentForm initial={follow} onClose={() => setFollow(null)} />}
    </Card>
  );
}

const More = ({ rows, limit, onAll }) => (rows.length > limit ? <div className="list-row"><Button size="sm" variant="ghost" onClick={onAll}>Show all {rows.length} <ChevronRight /></Button></div> : null);
const LIMIT = 6;

export function Transactions({ project: p, payments, onChanged }) {
  const { lookups } = useApp();
  const [form, setForm] = useState(null);
  const [limit, setLimit] = useState(LIMIT);
  const totalIn = sum(payments.filter((x) => x.direction === 'in'));
  const totalOut = sum(payments) - totalIn;
  return (
    <Card title="Transactions" sub={payments.length ? `${money(totalIn)} in · ${money(totalOut)} out` : null} pad={false} actions={<>
      {p.client_id && <Button size="sm" icon={ArrowDownLeft} onClick={() => setForm({ direction: 'in', client_id: p.client_id, project_id: p.id })}>In</Button>}
      <Button size="sm" icon={ArrowUpRight} onClick={() => setForm({ direction: 'out', project_id: p.id })}>Out</Button></>}>
      <div className="mt8">
        {payments.length === 0 && <p className="cm-none">No payments yet.</p>}
        {payments.slice(0, limit).map((x) => {
          const isIn = x.direction === 'in';
          return (
            <div key={x.id} className="list-row click" onClick={() => (isIn ? go(`/receipt/${x.id}`) : setForm(x))}>
              {isIn ? <ArrowDownLeft size={16} color="#16A34A" /> : <ArrowUpRight size={16} color="#5B636B" />}
              <div className="grow"><div className="cell-title">{isIn ? x.document_number || 'Advance' : x.party}</div><div className="cell-sub">{shortDate(x.date)} · {MODES.find((m) => m.value === x.mode)?.label || x.mode} · {x.number}</div></div>
              <span className="mono strong nowrap" style={{ color: isIn ? 'var(--green)' : undefined }}>{isIn ? '+' : '−'}{money(x.amount)}</span>
            </div>
          );
        })}
        <More rows={payments} limit={limit} onAll={() => setLimit(Infinity)} />
      </div>
      {form && lookups && <PaymentForm direction={form.direction} initial={form} onClose={() => setForm(null)} onSaved={onChanged} />}
    </Card>
  );
}

export function ProjectExpenses({ project: p, expenses, onChanged }) {
  const [editing, setEditing] = useState(null);
  const [limit, setLimit] = useState(LIMIT);
  return (
    <Card title="Purchases & expenses" sub={expenses.length ? `${money(sum(expenses))} in total` : null} pad={false}
      actions={<Button size="sm" icon={Plus} onClick={() => setEditing({ project_id: p.id })}>Add</Button>}>
      <div className="mt8">
        {expenses.length === 0 && <p className="cm-none">Nothing bought for this project yet. Add its domain, hosting, freelancers and other costs here.</p>}
        {expenses.slice(0, limit).map((e) => (
          <div key={e.id} className="list-row click" onClick={() => setEditing(e)}>
            <Wallet size={16} color="#5B636B" />
            <div className="grow"><div className="cell-title">{e.vendor || e.description || e.number}</div><div className="cell-sub">{[shortDate(e.date), e.category_name, e.vendor && e.description].filter(Boolean).join(' · ')}</div></div>
            <span className="mono strong nowrap">{money(e.amount)}</span>
          </div>
        ))}
        <More rows={expenses} limit={limit} onAll={() => setLimit(Infinity)} />
      </div>
      {editing && <FormDrawer title={editing.id ? `Edit ${editing.number}` : 'New purchase or expense'} resource="expenses" module="expenses" schema={expenseSchema}
        initial={{ date: todayISO(), mode: 'upi', ...editing }} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </Card>
  );
}
