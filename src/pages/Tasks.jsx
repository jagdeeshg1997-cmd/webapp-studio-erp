import { useMemo, useState } from 'react';
import { Plus, GanttChart, LayoutGrid, List, Search } from 'lucide-react';
import { useApp, useFetch } from '../lib/store.jsx';
import { todayISO } from '../lib/format.js';
import { Button, Card, Loading, Empty, Segmented } from '../components/ui.jsx';
import { Gantt, TaskBoard, TaskList, TaskForm } from '../components/Timeline.jsx';

export default function Tasks({ query }) {
  const { lookups } = useApp();
  const { data, reload } = useFetch('/tasks');
  const [view, setView] = useState(() => localStorage.getItem('ws.tasks.view') || 'timeline');
  const [project, setProject] = useState('');
  const [who, setWho] = useState('');
  const [showDone, setShowDone] = useState(true);
  const [q, setQ] = useState('');
  const [task, setTask] = useState(query.new ? {} : null);
  const tasks = useMemo(() => (data || []).filter((t) => (!project || t.project_id === Number(project))
    && (!who || t.assignee_id === Number(who)) && (showDone || t.status !== 'done')
    && t.title.toLowerCase().includes(q.toLowerCase())), [data, project, who, showDone, q]);
  if (!data) return <Loading />;
  const t0 = todayISO();
  const open = data.filter((t) => t.status !== 'done');
  const late = open.filter((t) => t.due_date && t.due_date < t0).length;
  const changeView = (v) => { setView(v); localStorage.setItem('ws.tasks.view', v); };
  return (
    <>
      <div className="page-head">
        <div><h1>Tasks & Timeline</h1><p>{open.length} open{late ? ` · ${late} late` : ''} · {data.length - open.length} completed</p></div>
        <div className="page-actions">
          <Segmented value={view} onChange={changeView} items={[{ value: 'timeline', label: 'Timeline', icon: GanttChart }, { value: 'board', label: 'Board', icon: LayoutGrid }, { value: 'list', label: 'List', icon: List }]} />
          <Button variant="primary" icon={Plus} onClick={() => setTask({ project_id: project || '' })}>Add task</Button>
        </div>
      </div>
      <Card pad={false}>
        <div className="toolbar">
          <div className="search" style={{ maxWidth: 240 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tasks…" /></div>
          <select className="select" style={{ width: 220 }} value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">All projects</option>
            {lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select className="select" style={{ width: 170 }} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Everyone</option>
            {lookups.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <label className="row small" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show completed</label>
        </div>
        {tasks.length === 0 ? <Empty title="No tasks match">Add a task or change the filters.</Empty>
          : view === 'timeline' ? <Gantt tasks={tasks} projects={lookups.projects} onOpen={setTask} />
            : view === 'board' ? <div style={{ padding: 14 }}><TaskBoard tasks={tasks} onOpen={setTask} onChanged={reload} /></div>
              : <TaskList tasks={tasks} onOpen={setTask} onChanged={reload} />}
      </Card>
      {view === 'timeline' && tasks.length > 0 && (
        <div className="row wrap small muted mt8" style={{ gap: 16 }}>
          <span className="row" style={{ gap: 6 }}><i style={{ width: 22, height: 10, borderRadius: 4, background: '#2F80ED' }} />Progress</span>
          <span className="row" style={{ gap: 6 }}><i style={{ width: 22, height: 10, borderRadius: 4, background: '#16A34A' }} />Completed</span>
          <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, transform: 'rotate(45deg)', background: '#16A34A', borderRadius: 2 }} />Completion date</span>
          <span className="row" style={{ gap: 6 }}><i style={{ width: 22, height: 10, borderRadius: 4, boxShadow: 'inset 0 0 0 1.5px #E5484D' }} />Late</span>
          <span className="row" style={{ gap: 6 }}><i style={{ width: 2, height: 12, background: '#E5484D' }} />Today</span>
        </div>
      )}
      {task && <TaskForm initial={task} onClose={() => setTask(null)} onSaved={reload} />}
    </>
  );
}
