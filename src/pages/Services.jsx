import { useState } from 'react';
import { Plus, Package } from 'lucide-react';
import { useApp, useFetch } from '../lib/store.jsx';
import { money } from '../lib/format.js';
import { Button, Card, Loading, Empty, Badge, Tabs } from '../components/ui.jsx';
import { FormDrawer } from '../components/FormDrawer.jsx';

const schema = [
  { name: 'name', label: 'Service name', required: true, full: true },
  { name: 'description', label: 'Short description', full: true },
  { name: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'one_time', label: 'One-time' }, { value: 'monthly', label: 'Monthly' }] },
  { name: 'category_id', label: 'Category', type: 'category', module: 'service' },
  { name: 'market_price', label: 'Market price (₹)', type: 'number', hint: 'Shown struck-through on quotations.' },
  { name: 'price', label: 'Our price (₹)', type: 'number', required: true },
  { name: 'gst_rate', label: 'GST rate (%)', type: 'select', options: ['0', '5', '12', '18', '28'], required: true },
  { name: 'sac', label: 'SAC code', hint: '998314 covers IT design and development services.' },
  { name: 'active', label: 'Available', type: 'switch', switchLabel: 'Show in the service picker', full: true },
];

export default function Services() {
  const { isAdmin } = useApp();
  const { data, reload } = useFetch('/services');
  const [tab, setTab] = useState('all');
  const [editing, setEditing] = useState(null);
  if (!data) return <Loading />;
  const rows = data.filter((s) => tab === 'all' || s.kind === tab);
  return (
    <>
      <div className="page-head">
        <div><h1>Services & Prices</h1><p>Your price list. Quotations and invoices pick services from here.</p></div>
        {isAdmin && <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add service</Button>}
      </div>
      <Card pad={false}>
        <div className="toolbar"><Tabs value={tab} onChange={setTab} items={[{ value: 'all', label: 'All', count: data.length }, { value: 'one_time', label: 'One-time', count: data.filter((s) => s.kind === 'one_time').length }, { value: 'monthly', label: 'Monthly', count: data.filter((s) => s.kind === 'monthly').length }]} /></div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Service</th><th>Type</th><th className="num">Market price</th><th className="num">Our price</th><th className="num">You save</th><th>GST</th><th /></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className={isAdmin ? 'click' : ''} onClick={() => isAdmin && setEditing({ ...s, gst_rate: String(s.gst_rate) })}>
                  <td><div className="cell-title">{s.name}</div><div className="cell-sub">{s.category_name}{s.sac ? ` · SAC ${s.sac}` : ''}</div></td>
                  <td><Badge tone={s.kind === 'monthly' ? 'violet' : 'blue'}>{s.kind === 'monthly' ? 'Monthly' : 'One-time'}</Badge></td>
                  <td className="num muted" style={{ textDecoration: 'line-through' }}>{money(s.market_price)}</td>
                  <td className="num strong">{money(s.price)}{s.kind === 'monthly' ? <span className="muted small">/mo</span> : ''}</td>
                  <td className="num" style={{ color: 'var(--blue-d)', fontWeight: 600 }}>{s.market_price > s.price ? `${Math.round((1 - s.price / s.market_price) * 100)}%` : '—'}</td>
                  <td className="small muted">{s.gst_rate}%</td>
                  <td>{!s.active && <Badge>Hidden</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <Empty icon={Package} title="No services" />}
        </div>
      </Card>
      {editing && <FormDrawer title={editing.id ? 'Edit service' : 'New service'} resource="services" schema={schema}
        initial={{ kind: 'one_time', gst_rate: '18', sac: '998314', active: 1, ...editing }} onClose={() => setEditing(null)} onSaved={reload} />}
    </>
  );
}
