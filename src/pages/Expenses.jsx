import { useMemo, useState } from 'react';
import { Plus, Search, Wallet } from 'lucide-react';
import { getBranchFilter } from '../lib/branch.js';
import { useApp, useFetch } from '../lib/store.jsx';
import { money, shortDate, todayISO } from '../lib/format.js';
import { Button, Card, Loading, Empty, Badge } from '../components/ui.jsx';
import { FormDrawer } from '../components/FormDrawer.jsx';
import { MODES } from './Payments.jsx';

const schema = [
  { name: 'date', label: 'Date', type: 'date', required: true },
  { name: 'amount', label: 'Amount (₹)', type: 'number', required: true },
  { name: 'category_id', label: 'Category', type: 'category', module: 'expense', hint: 'Add your own categories in Settings.' },
  { name: 'vendor', label: 'Paid to / vendor' },
  { name: 'description', label: 'What was it for?', full: true },
  { name: 'mode', label: 'Payment mode', type: 'select', required: true, options: MODES },
  { name: 'gst_amount', label: 'GST included (₹)', type: 'number', hint: 'For input tax credit once you are GST registered.' },
  { name: 'project_id', label: 'Project (optional)', type: 'project' },
  { name: 'reference', label: 'Bill / reference no.' },
];

export default function Expenses({ query }) {
  const { cats } = useApp();
  const { data, reload } = useFetch('/expenses');
  const [q, setQ] = useState('');
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [cat, setCat] = useState('');
  const [editing, setEditing] = useState(query?.new ? {} : null);
  const rows = useMemo(() => (data || []).filter((e) => (!month || e.date.startsWith(month)) && (!cat || e.category_id === Number(cat))
    && `${e.vendor || ''} ${e.description || ''} ${e.number}`.toLowerCase().includes(q.toLowerCase())), [data, q, month, cat]);
  if (!data) return <Loading />;
  const total = rows.reduce((a, e) => a + e.amount, 0);
  const months = [...new Set([todayISO().slice(0, 7), ...data.map((e) => e.date.slice(0, 7))])].sort().reverse();
  const byCat = Object.values(rows.reduce((acc, e) => {
    const k = e.category_name || 'Uncategorised';
    acc[k] = acc[k] || { name: k, color: e.category_color || '#94A3B8', total: 0 };
    acc[k].total += e.amount;
    return acc;
  }, {})).sort((a, b) => b.total - a.total);
  return (
    <>
      <div className="page-head">
        <div><h1>Expenses</h1><p>Running costs of the studio · {money(total)} {month ? 'this period' : 'in total'}</p></div>
        <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add expense</Button>
      </div>
      <div className="grid g3" style={{ alignItems: 'start' }}>
        <Card className="span2" pad={false}>
          <div className="toolbar">
            <div className="search" style={{ maxWidth: 220 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" /></div>
            <select className="select" style={{ width: 170 }} value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All months</option>
              {months.map((m) => <option key={m} value={m}>{new Date(m + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</option>)}
            </select>
            <select className="select" style={{ width: 180 }} value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">All categories</option>
              {cats('expense').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Date</th><th>Details</th><th>Category</th><th>Mode</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className="click" onClick={() => setEditing(e)}>
                    <td className="muted nowrap">{shortDate(e.date)}</td>
                    <td><div className="cell-title">{e.vendor || e.description}</div><div className="cell-sub">{e.vendor ? e.description : ''}{e.project_name ? ` · ${e.project_name}` : ''} · {e.number}</div></td>
                    <td>{e.category_name && <span className="chip"><i style={{ background: e.category_color }} />{e.category_name}</span>}</td>
                    <td><Badge tone="outline">{MODES.find((m) => m.value === e.mode)?.label || e.mode}</Badge></td>
                    <td className="num strong">{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && <tfoot><tr><td colSpan={4}>Total</td><td className="num">{money(total)}</td></tr></tfoot>}
            </table>
            {rows.length === 0 && <Empty icon={Wallet} title="No expenses for this filter" />}
          </div>
        </Card>
        <Card title="By category" sub={month ? new Date(month + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : 'All time'}>
          <div className="stack" style={{ gap: 12 }}>
            {byCat.length === 0 && <div className="small muted">Nothing yet.</div>}
            {byCat.map((c) => (
              <div key={c.name}>
                <div className="row between small"><span className="chip"><i style={{ background: c.color }} />{c.name}</span><span className="mono strong">{money(c.total)}</span></div>
                <div className="bar mt8"><i style={{ width: `${(c.total / byCat[0].total) * 100}%`, background: '#2F80ED' }} /></div>
              </div>
            ))}
          </div>
        </Card>
      </div>
      {editing && <FormDrawer title={editing.id ? `Edit ${editing.number}` : 'New expense'} resource="expenses" module="expenses" schema={schema}
        initial={{ date: todayISO(), mode: 'upi', ...(editing.id ? {} : { branch_id: /^\d+$/.test(getBranchFilter()) ? Number(getBranchFilter()) : null }), ...editing }} onClose={() => setEditing(null)} onSaved={reload} />}
    </>
  );
}
