import { useEffect, useRef, useState } from 'react';
import { stageOf } from '../lib/crm.js';
import { Wallet, TrendingUp, Repeat, AlertTriangle, ArrowRight, Phone, Users, ListChecks, FileText } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, compact, monthLabel, dayMonth, relDays, todayISO } from '../lib/format.js';
import { CommitmentsCard } from '../components/Commitments.jsx';
import { Card, StatusBadge, Loading, Button, Empty, Progress, useUi } from '../components/ui.jsx';

const INCOME = '#2F80ED';
const OUTFLOW = '#E07B39';

function CashChart({ months }) {
  const [hover, setHover] = useState(null);
  // On wide cards the drawing area widens instead of scaling up, so the chart stays a sensible height.
  const box = useRef(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(640, Math.round(e.contentRect.width / 1.4))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 220, padL = 44, padB = 26, padT = 10;
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.outflow]));
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  const plotW = W - padL, plotH = H - padB - padT;
  const groupW = plotW / months.length;
  const barW = Math.min(22 * (W / 640), 40, groupW / 3.2);
  const y = (v) => padT + plotH - (v / top) * plotH;
  const ticks = [0, top / 2, top];
  const bar = (x, v, color) => {
    const h = Math.max(0, (v / top) * plotH);
    if (h <= 0) return null;
    const r = Math.min(4, h);
    const yy = padT + plotH - h;
    return <path d={`M${x},${padT + plotH} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${padT + plotH} Z`} fill={color} />;
  };
  return (
    <div className="chart" ref={box} style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money in and money out by month, last six months">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="#EEF1F5" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8A939C">{compact(t)}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const gx = padL + i * groupW + groupW / 2;
          return (
            <g key={m.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={padL + i * groupW} y={padT} width={groupW} height={plotH} fill={hover === i ? '#F5F7FA' : 'transparent'} />
              {bar(gx - barW - 1, m.income, INCOME)}
              {bar(gx + 1, m.outflow, OUTFLOW)}
              <text x={gx} y={H - 6} textAnchor="middle" fontSize="11.5" fill="#5B636B">{monthLabel(m.month)}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="tip" style={{ left: `${((padL + hover * groupW + groupW / 2) / W) * 100}%`, top: `${(y(Math.max(months[hover].income, months[hover].outflow)) / H) * 100}%` }}>
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{new Date(months[hover].month + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</div>
          <div><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: INCOME, marginRight: 6 }} />Money in {money(months[hover].income)}</div>
          <div><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: OUTFLOW, marginRight: 6 }} />Money out {money(months[hover].outflow)}</div>
          <div style={{ color: '#9FB7D3' }}>Net {money(months[hover].income - months[hover].outflow)}</div>
        </div>
      )}
    </div>
  );
}

const FUNNEL = ['new', 'contacted', 'discovery', 'qualified', 'demo', 'proposal', 'concept', 'negotiation', 'won'];

export default function Dashboard() {
  const { user } = useApp();
  const { toast } = useUi();
  const { data: d } = useFetch('/dashboard');
  if (!d) return <Loading />;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const funnelMax = Math.max(1, ...FUNNEL.map((s) => d.lead_funnel.find((f) => f.status === s)?.n || 0));
  const billNow = async (sub) => {
    try {
      const r = await api.post(`/subscriptions/${sub.id}/invoice`);
      toast(`Invoice created for ${sub.client_name}`);
      go(`/doc/${r.id}`);
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greet}, {user.name.split(' ')[0]}</h1>
          <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <div className="page-actions">
          <Button icon={Users} onClick={() => go('/leads?new=1')}>Add enquiry</Button>
          <Button variant="navy" icon={FileText} onClick={() => go('/doc/new?type=quotation')}>New quotation</Button>
        </div>
      </div>

      <CommitmentsCard />

      <div className="grid g4">
        <div className="card stat hero">
          <div className="label"><span className="ico"><Wallet /></span>To collect</div>
          <div className="value">{money(d.receivable)}</div>
          <div className="foot">
            {d.overdue_count ? `${money(d.overdue)} overdue on ${d.overdue_count} invoice${d.overdue_count > 1 ? 's' : ''}` : 'Nothing overdue'}
            {d.order_balance > 0 && ` · incl. ${money(d.order_balance)} on sale orders`}
          </div>
        </div>
        <div className="card stat">
          <div className="label"><span className="ico"><TrendingUp /></span>Collected this month</div>
          <div className="value">{money(d.collected_month)}</div>
          <div className="foot">Spent {money(d.spent_month)} · Net {money(d.collected_month - d.spent_month)}</div>
        </div>
        <div className="card stat">
          <div className="label"><span className="ico" style={{ background: '#F1EBFE', color: '#7C3AED' }}><Repeat /></span>Monthly recurring</div>
          <div className="value">{money(d.mrr)}</div>
          <div className="foot">{d.subs_active} active subscription{d.subs_active === 1 ? '' : 's'}</div>
        </div>
        <div className="card stat">
          <div className="label"><span className="ico" style={{ background: '#E9F7EE', color: '#16A34A' }}><Users /></span>Open pipeline</div>
          <div className="value">{money(d.pipeline_value)}</div>
          <div className="foot">{d.leads_open} open enquiries{d.won_month > 0 ? ` · won ${money(d.won_month)} this month` : ''} · {d.tasks_open} open tasks{d.tasks_overdue ? `, ${d.tasks_overdue} late` : ''}</div>
        </div>
      </div>

      <div className="dash">
      <div className="grid g3 mt16">
        <Card className="span2" title="Money in vs money out" sub="Payments received against payments made and expenses, last 6 months"
          actions={<div className="chart-legend"><span><i style={{ background: INCOME }} />Money in</span><span><i style={{ background: OUTFLOW }} />Money out</span></div>}>
          <CashChart months={d.months} />
        </Card>
        <Card title="Lead pipeline" sub="Leads at each stage" actions={<Button size="sm" variant="ghost" onClick={() => go('/leads')}>Open <ArrowRight size={14} /></Button>}>
          <div className="stack" style={{ gap: 9 }}>
            {FUNNEL.map((s) => {
              const f = d.lead_funnel.find((x) => x.status === s) || { n: 0, v: 0 };
              return (
                <div key={s}>
                  <div className="row between small"><span style={{ fontWeight: 500 }}>{stageOf(s).name}</span><span className="muted">{f.n} · {compact(f.v)}</span></div>
                  <div className="bar mt8" style={{ height: 8 }}><i style={{ width: `${(f.n / funnelMax) * 100}%`, background: stageOf(s).color }} /></div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="grid g3 mt16">
        <Card title="Subscription renewals" sub="Due in the next 14 days" pad={false}
          actions={<Button size="sm" variant="ghost" onClick={() => go('/subscriptions')}>All <ArrowRight size={14} /></Button>}>
          <div className="mt8">
            {d.renewals.length === 0 && <Empty icon={Repeat}>No renewals due soon.</Empty>}
            {d.renewals.map((r) => {
              const late = r.next_due_date < todayISO();
              return (
                <div key={r.id} className="list-row">
                  <div className={`date-tile ${late ? 'late' : ''}`}><b>{new Date(r.next_due_date).getDate()}</b><small>{new Date(r.next_due_date).toLocaleDateString('en-IN', { month: 'short' })}</small></div>
                  <div className="grow"><div className="cell-title ellipsis">{r.client_name}</div><div className="cell-sub ellipsis">{r.name} · {money(r.amount)}</div></div>
                  <Button size="sm" onClick={() => billNow(r)}>Bill</Button>
                </div>
              );
            })}
          </div>
        </Card>
        <Card title="Follow-ups" sub="Enquiries to call back" pad={false}
          actions={<Button size="sm" variant="ghost" onClick={() => go('/leads')}>All <ArrowRight size={14} /></Button>}>
          <div className="mt8">
            {d.followUps.length === 0 && <Empty icon={Phone}>You are all caught up.</Empty>}
            {d.followUps.map((l) => (
              <div key={l.id} className="list-row click" onClick={() => go(`/leads?open=${l.id}`)}>
                <div className={`date-tile ${l.follow_up_date < todayISO() ? 'late' : ''}`}><b>{new Date(l.follow_up_date).getDate()}</b><small>{new Date(l.follow_up_date).toLocaleDateString('en-IN', { month: 'short' })}</small></div>
                <div className="grow"><div className="cell-title ellipsis">{l.company || l.name}</div><div className="cell-sub">{l.name} · {relDays(l.follow_up_date)}</div></div>
                {l.phone && <a className="btn sm icon" href={`tel:${l.phone}`} onClick={(e) => e.stopPropagation()} aria-label="Call"><Phone /></a>}
              </div>
            ))}
          </div>
        </Card>
        <Card title="Active projects" sub="Task completion" pad={false}
          actions={<Button size="sm" variant="ghost" onClick={() => go('/projects')}>All <ArrowRight size={14} /></Button>}>
          <div className="mt8">
            {d.projects.length === 0 && <Empty icon={ListChecks}>No active projects.</Empty>}
            {d.projects.map((p) => (
              <div key={p.id} className="list-row click" onClick={() => go(`/projects/${p.id}`)}>
                <div className="grow">
                  <div className="row between"><span className="cell-title ellipsis">{p.name}</span><span className="small strong">{Math.round(p.progress)}%</span></div>
                  <div className="cell-sub mb8">{p.client_name} · due {dayMonth(p.end_date)}</div>
                  <Progress value={p.progress} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt16 dash-docs" title="Recent documents" pad={false}>
        <div className="table-wrap mt8">
          <table className="tbl">
            <thead><tr><th>Number</th><th>Type</th><th>Client</th><th>Date</th><th className="num">Total</th><th>Status</th></tr></thead>
            <tbody>
              {d.recentDocs.map((doc) => (
                <tr key={doc.id} className="click" onClick={() => go(`/doc/${doc.id}`)}>
                  <td className="cell-title">{doc.number}</td>
                  <td className="muted" style={{ textTransform: 'capitalize' }}>{doc.type.replace('_', ' ')}</td>
                  <td>{doc.client_name}</td>
                  <td className="muted">{dayMonth(doc.date)}</td>
                  <td className="num">{money(doc.total)}</td>
                  <td><StatusBadge status={doc.state} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.recentDocs.length === 0 && <Empty icon={FileText} title="No documents yet">Create your first quotation to get started.</Empty>}
        </div>
      </Card>
      </div>
      {d.overdue_count > 0 && (
        <div className="alert warn mt16" style={{ cursor: 'pointer' }} onClick={() => go('/invoices?state=overdue')}>
          <AlertTriangle />{d.overdue_count} invoice{d.overdue_count > 1 ? 's are' : ' is'} overdue, {money(d.overdue)} in total. Open invoices to follow up.
        </div>
      )}
    </>
  );
}
