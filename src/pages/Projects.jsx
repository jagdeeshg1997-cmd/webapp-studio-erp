import { useState } from 'react';
import { PaymentForm } from './Payments.jsx';
import { Plus, FolderKanban, Pencil, GanttChart, LayoutGrid, List, Calendar, IndianRupee, Receipt, BellRing } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { money, shortDate, todayISO, addDays, daysBetween } from '../lib/format.js';
import { Button, Card, Loading, Empty, StatusBadge, Ring, Segmented, Tabs, label } from '../components/ui.jsx';
import { FormDrawer } from '../components/FormDrawer.jsx';
import { Gantt, TaskBoard, TaskList, TaskForm } from '../components/Timeline.jsx';

const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];
export const projectSchema = [
  { name: 'name', label: 'Project name', required: true, full: true },
  { name: 'client_id', label: 'Client', type: 'client' },
  { name: 'status', label: 'Status', type: 'select', required: true, options: PROJECT_STATUSES.map((s) => ({ value: s, label: label(s) })) },
  { name: 'start_date', label: 'Start date', type: 'date' },
  { name: 'end_date', label: 'Target end date', type: 'date' },
  { name: 'budget', label: 'Project value (₹)', type: 'number' },
  { name: 'color', label: 'Colour on timeline', type: 'color', full: true },
  { name: 'description', label: 'Description', type: 'textarea', full: true },
];

export function Projects({ query }) {
  const { data, reload } = useFetch('/projects');
  const [tab, setTab] = useState('open');
  const [editing, setEditing] = useState(query?.new ? { client_id: query.client || '' } : null);
  if (!data) return <Loading />;
  const rows = data.filter((p) => (tab === 'open' ? ['planning', 'active', 'on_hold'].includes(p.status) : tab === 'all' ? true : p.status === tab));
  const t0 = todayISO();
  return (
    <>
      <div className="page-head">
        <div><h1>Projects</h1><p>Client work and how far along it is. Clients with an open project can use the portal.</p></div>
        <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>New project</Button>
      </div>
      <div className="mb16"><Tabs value={tab} onChange={setTab} items={[
        { value: 'open', label: 'Open', count: data.filter((p) => ['planning', 'active', 'on_hold'].includes(p.status)).length },
        { value: 'completed', label: 'Completed', count: data.filter((p) => p.status === 'completed').length },
        { value: 'all', label: 'All', count: data.length }]} /></div>
      <div className="grid g3 proj-grid">
        {rows.map((p) => {
          const left = p.end_date ? daysBetween(t0, p.end_date) : null;
          return (
            <div key={p.id} className="card proj-card" onClick={() => go(`/projects/${p.id}`)}>
              <div className="stripe" style={{ background: p.color }} />
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <div className="grow"><h3 style={{ fontSize: 15.5 }}>{p.name}</h3><div className="small muted">{p.client_name || 'Internal'}</div></div>
                <Ring value={p.progress} color={p.status === 'completed' ? '#16A34A' : p.color} />
              </div>
              <div className="row wrap small muted" style={{ gap: 14 }}>
                <span className="row" style={{ gap: 5 }}><Calendar size={14} />{shortDate(p.start_date)} – {shortDate(p.end_date)}</span>
                {p.budget > 0 && <span className="row" style={{ gap: 5 }}><IndianRupee size={14} />{money(p.budget, { symbol: false })}</span>}
              </div>
              <div className="row between">
                <StatusBadge status={p.status} />
                <span className="small muted">{p.done_count}/{p.task_count} tasks{left !== null && p.status !== 'completed' ? ` · ${left >= 0 ? `${left} days left` : `${-left} days late`}` : ''}</span>
              </div>
            </div>
          );
        })}
      </div>
      {rows.length === 0 && <Card><Empty icon={FolderKanban} title="No projects here">Create a project, then add tasks to see the timeline.</Empty></Card>}
      {editing && <FormDrawer title={editing.id ? 'Edit project' : 'New project'} resource="projects" module="projects" schema={projectSchema}
        initial={{ status: 'active', color: '#2F80ED', start_date: todayISO(), end_date: addDays(todayISO(), 30), ...editing }}
        onClose={() => setEditing(null)} onSaved={(p) => { reload(); if (p && !editing.id) go(`/projects/${p.id}`); }} />}
    </>
  );
}

export function ProjectDetail({ id }) {
  const { lookups } = useApp();
  const { data: p, reload } = useFetch(`/projects/${id}`);
  const { data: allTasks, reload: reloadTasks } = useFetch('/tasks');
  const { data: docs, reload: reloadDocs } = useFetch('/documents');
  const [paying, setPaying] = useState(null);
  const [view, setView] = useState(() => localStorage.getItem('ws.project.view') || 'timeline');
  const [editing, setEditing] = useState(false);
  const [task, setTask] = useState(null);
  if (!p || !allTasks || !docs) return <Loading />;
  const tasks = allTasks.filter((t) => t.project_id === Number(id));
  const myDocs = docs.filter((d) => d.project_id === Number(id));
  const changeView = (v) => { setView(v); localStorage.setItem('ws.project.view', v); };
  const refresh = () => { reload(); reloadTasks(); };
  const late = tasks.filter((t) => t.status !== 'done' && t.due_date && t.due_date < todayISO()).length;
  const live = myDocs.filter((d) => !['draft', 'cancelled'].includes(d.state));
  const invoices = live.filter((d) => d.type === 'invoice');
  const orders = live.filter((d) => d.type === 'sale_order' && d.status === 'confirmed');
  const invoiced = invoices.reduce((a, d) => a + d.total, 0);
  const received = [...invoices, ...orders].reduce((a, d) => a + (d.paid || 0), 0);
  const dues = [...invoices.filter((d) => d.balance > 0.5), ...orders.filter((d) => d.balance > 0.5)]
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'));
  const toCollect = dues.reduce((a, d) => a + d.balance, 0);
  const overdueAmt = dues.filter((d) => d.state === 'overdue').reduce((a, d) => a + d.balance, 0);

  return (
    <>
      <div className="crumbs"><a href="#/projects">Projects</a> / <span>{p.name}</span></div>
      <div className="page-head">
        <div className="row">
          <Ring value={p.progress} color={p.status === 'completed' ? '#16A34A' : p.color} size={60} />
          <div><h1>{p.name}</h1><p>{p.client_id ? <a href={`#/clients/${p.client_id}`}>{p.client_name}</a> : 'Internal'} · {shortDate(p.start_date)} – {shortDate(p.end_date)}</p></div>
          <StatusBadge status={p.status} />
        </div>
        <div className="page-actions">
          <Segmented value={view} onChange={changeView} items={[{ value: 'timeline', label: 'Timeline', icon: GanttChart }, { value: 'board', label: 'Board', icon: LayoutGrid }, { value: 'list', label: 'List', icon: List }]} />
          <Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
          <Button variant="primary" icon={Plus} onClick={() => setTask({ project_id: p.id })}>Add task</Button>
        </div>
      </div>
      <div className="grid g4 mb16">
        <div className="card stat"><div className="label">Completion</div><div className="value">{Math.round(p.progress)}%</div><div className="foot">{p.done_count} of {p.task_count} tasks done{late ? <span style={{ color: 'var(--red)' }}> · {late} late</span> : ''}</div></div>
        <div className="card stat"><div className="label">Project value</div><div className="value">{money(p.budget)}</div></div>
        <div className="card stat"><div className="label">Invoiced</div><div className="value">{money(invoiced)}</div><div className="foot">{money(received)} received</div></div>
        <div className="card stat"><div className="label">To collect</div><div className="value" style={{ color: overdueAmt ? 'var(--red)' : undefined }}>{money(toCollect)}</div><div className="foot">{overdueAmt ? `${money(overdueAmt)} overdue` : dues.length ? `${dues.length} pending` : 'All settled'}</div></div>
      </div>
      {dues.length > 0 && (
        <Card className="mb16" title="Payment follow-ups" pad={false}>
          <div className="mt8">{dues.map((d) => {
            const days = d.due_date ? daysBetween(todayISO(), d.due_date) : null;
            const when = d.type === 'sale_order' ? 'Advance / balance on order' : days === null ? 'No due date' : days < 0 ? `Overdue by ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'Due today' : `Due ${shortDate(d.due_date)}`;
            return (
              <div key={d.id} className="list-row pay-row">
                <BellRing size={16} color={days !== null && days < 0 ? '#DC2626' : '#5B636B'} />
                <div className="grow click" onClick={() => go(`/doc/${d.id}`)}>
                  <div className="cell-title">{d.number} <span className="mono">{money(d.balance)}</span></div>
                  <div className={`small ${days !== null && days < 0 ? 'overdue' : 'muted'}`}>{when}{d.paid > 0 ? ` · ${money(d.paid)} paid` : ''}</div>
                </div>
                <Button size="sm" icon={IndianRupee} onClick={() => setPaying(d)}>Record</Button>
              </div>);
          })}</div>
        </Card>
      )}
      <Card pad={false}>
        {tasks.length === 0 ? <Empty title="No tasks yet" action={<Button variant="primary" icon={Plus} onClick={() => setTask({ project_id: p.id })}>Add the first task</Button>}>Break the project into tasks with start and due dates to build its timeline.</Empty>
          : view === 'timeline' ? <Gantt tasks={tasks} projects={lookups.projects.filter((x) => x.id === p.id)} onOpen={setTask} groupBy={false} />
            : view === 'board' ? <div style={{ padding: 14 }}><TaskBoard tasks={tasks} onOpen={setTask} onChanged={refresh} showProject={false} /></div>
              : <TaskList tasks={tasks} onOpen={setTask} onChanged={refresh} />}
      </Card>
      {myDocs.length > 0 && (
        <Card className="mt16" title="Documents for this project" pad={false}>
          <div className="mt8">{myDocs.map((d) => (
            <div key={d.id} className="list-row click" onClick={() => go(`/doc/${d.id}`)}>
              <Receipt size={16} color="#5B636B" /><div className="grow"><span className="cell-title">{d.number}</span> <span className="small muted">{shortDate(d.date)}</span></div>
              <span className="mono">{money(d.total)}</span><StatusBadge status={d.state} />
            </div>))}
          </div>
        </Card>
      )}
      {p.description && <Card className="mt16" title="Description"><div style={{ whiteSpace: 'pre-wrap' }}>{p.description}</div></Card>}
      {editing && <FormDrawer title="Edit project" resource="projects" module="projects" schema={projectSchema} initial={p} onClose={() => setEditing(false)} onSaved={(x) => (x ? reload() : go('/projects'))} />}
      {task && <TaskForm initial={task} onClose={() => setTask(null)} onSaved={refresh} />}
      {paying && <PaymentForm direction="in" initial={{ document_id: paying.id, client_id: paying.client_id, amount: Math.max(0, paying.balance), category_id: '' }}
        onClose={() => setPaying(null)} onSaved={() => { setPaying(null); reloadDocs(); }} />}
    </>
  );
}
