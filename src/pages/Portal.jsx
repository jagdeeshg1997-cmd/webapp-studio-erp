import { useEffect, useState } from 'react';
import { LogOut, FileText, Download, Phone, Mail, MessageCircle, FolderKanban, CheckCircle2, Repeat } from 'lucide-react';
import { api } from '../lib/api.js';
import { money, shortDate, cleanPhone } from '../lib/format.js';
import { Button, Card, Loading, Empty, StatusBadge, Ring } from '../components/ui.jsx';
import { Gantt } from '../components/Timeline.jsx';
import { DOC_LABELS } from '../../shared/calc.js';

export default function Portal({ user, onSignOut }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.get('/portal').then(setD).catch((e) => setErr(e.message)); }, []);
  return (
    <div style={{ minHeight: '100%', background: 'var(--bg)' }}>
      <header className="public-top">
        <img src="/logo-reverse.svg" alt="Webapp Studio" />
        <div className="row"><span className="small hide-sm" style={{ color: '#C9D6E6' }}>{user.name}</span><Button size="sm" icon={LogOut} onClick={onSignOut}>Sign out</Button></div>
      </header>
      <div className="content" style={{ maxWidth: 1100, paddingTop: 28 }}>
        {err && <div className="alert error">{err}</div>}
        {!d && !err && <Loading />}
        {d && <PortalBody d={d} />}
      </div>
    </div>
  );
}

function PortalBody({ d }) {
  const open = d.projects.filter((p) => ['planning', 'active', 'on_hold'].includes(p.status));
  const due = d.documents.filter((x) => x.type === 'invoice' && ['unpaid', 'partial', 'overdue'].includes(x.state));
  const dueTotal = due.reduce((a, x) => a + x.balance, 0);
  const b = d.business;
  return (
    <div className="stack">
      <div className="portal-hero">
        <div className="eyebrow" style={{ color: '#8DBBF7' }}>Client portal</div>
        <h1 className="mt8">Hello, {d.client.contact_person || d.client.name}</h1>
        <p>Here is where your work with {b.name} stands today.</p>
        <div className="row wrap mt16" style={{ gap: 28 }}>
          <div><div className="small" style={{ color: '#9FB7D3' }}>Active projects</div><div style={{ fontSize: 24, fontWeight: 600 }}>{open.length}</div></div>
          <div><div className="small" style={{ color: '#9FB7D3' }}>Balance due</div><div style={{ fontSize: 24, fontWeight: 600 }}>{money(dueTotal)}</div></div>
          <div><div className="small" style={{ color: '#9FB7D3' }}>Paid so far</div><div style={{ fontSize: 24, fontWeight: 600 }}>{money(d.payments.reduce((a, p) => a + p.amount, 0))}</div></div>
        </div>
      </div>

      {d.projects.map((p) => {
        const tasks = d.tasks.filter((t) => t.project_id === p.id);
        return (
          <Card key={p.id} pad={false}>
            <div className="card-pad row between wrap">
              <div className="row"><Ring value={p.progress} color={p.status === 'completed' ? '#16A34A' : '#2F80ED'} /><div><h3>{p.name}</h3><div className="small muted">{shortDate(p.start_date)} – {shortDate(p.end_date)} · {p.done_count} of {p.task_count} steps done</div></div></div>
              <StatusBadge status={p.status} />
            </div>
            {tasks.length > 0 && <Gantt tasks={tasks} projects={[]} groupBy={false} />}
          </Card>
        );
      })}
      {d.projects.length === 0 && <Card><Empty icon={FolderKanban}>No projects to show yet.</Empty></Card>}

      <div className="grid g2" style={{ alignItems: 'start' }}>
        <Card title="Documents" pad={false}>
          <div className="mt8">
            {d.documents.length === 0 && <Empty icon={FileText}>No documents yet.</Empty>}
            {d.documents.map((x) => (
              <a key={x.id} className="list-row click" href={`/share/d/${x.share_token}`} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
                <FileText size={18} color="#2F80ED" />
                <div className="grow"><div className="cell-title">{DOC_LABELS[x.type]} {x.number}</div><div className="cell-sub">{shortDate(x.date)} · {money(x.total)}</div></div>
                <StatusBadge status={x.state} /><Download size={16} color="#5B636B" />
              </a>
            ))}
          </div>
        </Card>
        <div className="stack">
          <Card title="Payments" pad={false}>
            <div className="mt8">
              {d.payments.length === 0 && <Empty icon={CheckCircle2}>No payments yet.</Empty>}
              {d.payments.map((p) => (
                <a key={p.id} className="list-row click" href={`/share/r/${p.share_token}`} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
                  <CheckCircle2 size={18} color="#16A34A" /><div className="grow"><div className="cell-title">{money(p.amount)}</div><div className="cell-sub">{p.number} · {shortDate(p.date)}</div></div>
                </a>
              ))}
            </div>
          </Card>
          {d.subscriptions.length > 0 && (
            <Card title="Monthly services" pad={false}>
              <div className="mt8">{d.subscriptions.map((s) => (
                <div key={s.id} className="list-row"><Repeat size={18} color="#7C3AED" /><div className="grow"><div className="cell-title">{s.name}</div><div className="cell-sub">{money(s.amount)}/month · next bill {shortDate(s.next_due_date)}</div></div><StatusBadge status={s.status} /></div>
              ))}</div>
            </Card>
          )}
          <Card title="Need something?">
            <div className="row wrap">
              {b.phone && <a className="btn" href={`tel:${b.phone}`}><Phone />Call</a>}
              {b.phone && <a className="btn wa" href={`https://wa.me/${cleanPhone(b.phone)}`} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp</a>}
              {b.email && <a className="btn" href={`mailto:${b.email}`}><Mail />Email</a>}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
