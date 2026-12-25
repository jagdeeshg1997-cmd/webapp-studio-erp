import { useState } from 'react';
import { Plus, FolderKanban, Pencil, GanttChart, LayoutGrid, List, Calendar, IndianRupee } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { money, shortDate, todayISO, addDays, daysBetween } from '../lib/format.js';
import { Button, Card, Loading, Empty, StatusBadge, Ring, Segmented, Tabs, label, useUi } from '../components/ui.jsx';
import { FormDrawer } from '../components/FormDrawer.jsx';
import { Gantt, TaskBoard, TaskList, TaskForm } from '../components/Timeline.jsx';
import { StageBar, Workflow, Updates } from '../components/ProjectWorkflow.jsx';
import { Billing, ProjectExpenses, Transactions, projectMoney } from '../components/ProjectMoney.jsx';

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
              {p.status !== 'cancelled' && <StageBar project={p} />}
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
  const { toast } = useUi();
  const { data: p, reload } = useFetch(`/projects/${id}`);
  const { data: page, error, reload: reloadPage } = useFetch(`/projects/${id}/page`);
  const { data: allTasks, reload: reloadTasks } = useFetch('/tasks');
  const [view, setView] = useState(() => localStorage.getItem('ws.project.view') || 'timeline');
  const [editing, setEditing] = useState(false);
  const [task, setTask] = useState(null);
  if (error && !page) return <Card><Empty icon={FolderKanban} title="This project could not be opened" action={<Button onClick={() => go('/projects')}>All projects</Button>}>{error.message}</Empty></Card>;
  if (!p || !page || !allTasks) return <Loading />;
  const tasks = allTasks.filter((t) => t.project_id === Number(id));
  const changeView = (v) => { setView(v); localStorage.setItem('ws.project.view', v); };
  const refresh = () => Promise.all([reload(), reloadPage()]);
  const refreshTasks = () => { reload(); reloadTasks(); };
  const complete = async () => {
    try { await api.put(`/projects/${p.id}`, { status: 'completed' }); toast('Project completed'); } catch (e) { toast(e.message, 'error'); }
    reload();
  };
  const late = tasks.filter((t) => t.status !== 'done' && t.due_date && t.due_date < todayISO()).length;
  const m = projectMoney(page);

  return (
    <>
      <div className="crumbs"><a href="#/projects">Projects</a> / <span>{p.name}</span></div>
      <div className="page-head">
        <div className="row">
          <div><h1>{p.name}</h1><p>{p.client_id ? <a href={`#/clients/${p.client_id}`}>{p.client_name}</a> : 'Internal'} · {shortDate(p.start_date)} – {shortDate(p.end_date)}</p></div>
          <StatusBadge status={p.status} />
        </div>
        <div className="page-actions"><Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button></div>
      </div>
      <Workflow project={p} onChanged={refresh} onComplete={complete} />
      <div className="grid g4 mb16">
        <div className="card stat"><div className="label">Project value</div><div className="value">{money(p.budget)}</div><div className="foot">{money(m.invoiced)} invoiced</div></div>
        <div className="card stat"><div className="label">Received</div><div className="value">{money(m.received)}</div>{m.advance > 0 && <div className="foot">{money(m.advance)} not matched to an invoice</div>}</div>
        <div className="card stat"><div className="label">To collect</div><div className="value" style={{ color: m.overdue ? 'var(--red)' : undefined }}>{money(m.toCollect)}</div><div className="foot">{m.overdue ? `${money(m.overdue)} overdue` : m.dues.length ? `${m.dues.length} pending` : 'Nothing pending'}</div></div>
        <div className="card stat"><div className="label">Spent</div><div className="value">{money(m.spent)}</div><div className="foot">{!m.spent ? 'Nothing spent yet' : m.received >= m.spent ? `${money(m.received - m.spent)} left from received` : `${money(m.spent - m.received)} more than received`}</div></div>
      </div>
      <Billing project={p} page={page} dues={m.dues} onChanged={refresh} onAddClient={() => setEditing(true)} />
      <div className="proj-cols mb16">
        <Updates projectId={p.id} updates={page.updates} onChanged={reloadPage} />
        <Transactions project={p} payments={page.payments} onChanged={reloadPage} />
        <ProjectExpenses project={p} expenses={page.expenses} onChanged={reloadPage} />
      </div>
      <Card pad={false} title="Tasks" sub={tasks.length ? <>{p.done_count} of {p.task_count} done · {Math.round(p.progress)}%{late ? <span style={{ color: 'var(--red)' }}> · {late} late</span> : ''}</> : null}
        className="proj-tasks" actions={tasks.length > 0 && <>
          <Segmented value={view} onChange={changeView} items={[{ value: 'timeline', label: 'Timeline', icon: GanttChart }, { value: 'board', label: 'Board', icon: LayoutGrid }, { value: 'list', label: 'List', icon: List }]} />
          <Button icon={Plus} onClick={() => setTask({ project_id: p.id })}>Add task</Button></>}>
        <div className="mt16">
          {tasks.length === 0 ? <Empty title="No tasks yet" action={<Button icon={Plus} onClick={() => setTask({ project_id: p.id })}>Add the first task</Button>}>Break the project into tasks with start and due dates to build its timeline.</Empty>
            : view === 'timeline' ? <Gantt tasks={tasks} projects={lookups.projects.filter((x) => x.id === p.id)} onOpen={setTask} groupBy={false} />
              : view === 'board' ? <div style={{ padding: 14 }}><TaskBoard tasks={tasks} onOpen={setTask} onChanged={refreshTasks} showProject={false} /></div>
                : <TaskList tasks={tasks} onOpen={setTask} onChanged={refreshTasks} />}
        </div>
      </Card>
      {p.description && <Card className="mt16" title="Description"><div style={{ whiteSpace: 'pre-wrap' }}>{p.description}</div></Card>}
      {editing && <FormDrawer title="Edit project" resource="projects" module="projects" schema={projectSchema} initial={p} onClose={() => setEditing(false)} onSaved={(x) => (x ? refresh() : go('/projects'))} />}
      {task && <TaskForm initial={task} onClose={() => setTask(null)} onSaved={refreshTasks} />}
    </>
  );
}
