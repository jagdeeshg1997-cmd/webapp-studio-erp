import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Calendar, CheckCircle2, AlertCircle } from 'lucide-react';
import { todayISO, addDays, daysBetween, dayMonth } from '../lib/format.js';
import { StatusBadge, Avatar, Button, label } from './ui.jsx';
import { api } from '../lib/api.js';
import { useUi } from './ui.jsx';
import { FormDrawer } from './FormDrawer.jsx';

export const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done'];

export const taskSchema = [
  { name: 'title', label: 'Task', required: true, full: true },
  { name: 'project_id', label: 'Project', type: 'project' },
  { name: 'assignee_id', label: 'Assigned to', type: 'user' },
  { name: 'status', label: 'Status', type: 'select', required: true, options: TASK_STATUSES.map((s) => ({ value: s, label: label(s) })) },
  { name: 'priority', label: 'Priority', type: 'select', required: true, options: ['low', 'medium', 'high', 'urgent'].map((s) => ({ value: s, label: label(s) })) },
  { name: 'start_date', label: 'Start date', type: 'date' },
  { name: 'due_date', label: 'Due date', type: 'date' },
  { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, step: 5 },
  { name: 'category_id', label: 'Category', type: 'category', module: 'task' },
  { name: 'description', label: 'Description', type: 'textarea', full: true },
  { name: 'client_visible', label: 'Client portal', type: 'switch', switchLabel: 'Show this task to the client', full: true },
];

export function TaskForm({ initial, onClose, onSaved }) {
  return (
    <FormDrawer title={initial?.id ? 'Edit task' : 'New task'} resource="tasks" module="tasks" schema={taskSchema}
      initial={{ status: 'todo', priority: 'medium', progress: 0, client_visible: 1, start_date: todayISO(), due_date: addDays(todayISO(), 7), ...initial }}
      onClose={onClose} onSaved={onSaved} />
  );
}

/** Kanban board for tasks with drag-and-drop between statuses. */
export function TaskBoard({ tasks, onOpen, onChanged, showProject = true }) {
  const { toast } = useUi();
  const [over, setOver] = useState(null);
  const drop = async (e, status) => {
    e.preventDefault(); setOver(null);
    const id = Number(e.dataTransfer.getData('text/plain'));
    const t = tasks.find((x) => x.id === id);
    if (!t || t.status === status) return;
    try { await api.put(`/tasks/${id}`, { status }); toast(status === 'done' ? `“${t.title}” completed` : `Moved to ${label(status)}`); onChanged(); } catch (err) { toast(err.message, 'error'); }
  };
  const t0 = todayISO();
  return (
    <div className="kanban">
      {TASK_STATUSES.map((s) => {
        const col = tasks.filter((t) => t.status === s);
        return (
          <div key={s} className={`kcol ${over === s ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, s)}>
            <div className="kcol-head"><StatusBadge status={s} /><span className="n">{col.length}</span></div>
            <div className="kcards">
              {col.map((t) => {
                const late = t.status !== 'done' && t.due_date && t.due_date < t0;
                return (
                  <div key={t.id} className="kcard" draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(t.id)); e.currentTarget.classList.add('dragging'); }}
                    onDragEnd={(e) => e.currentTarget.classList.remove('dragging')} onClick={() => onOpen(t)}>
                    {showProject && t.project_name && <div className="chip tiny mb8"><i style={{ background: t.project_color }} />{t.project_name}</div>}
                    <h4>{t.title}</h4>
                    {t.status !== 'done' && t.progress > 0 && <div className="bar mt8"><i style={{ width: `${t.progress}%` }} /></div>}
                    <div className="meta">
                      {t.status === 'done' ? <span style={{ color: 'var(--green)', display: 'inline-flex', gap: 4, alignItems: 'center' }}><CheckCircle2 />Done {dayMonth(t.completed_at)}</span>
                        : t.due_date && <span className={late ? 'overdue' : ''} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>{late ? <AlertCircle /> : <Calendar />}{dayMonth(t.due_date)}</span>}
                      {t.priority !== 'medium' && <StatusBadge status={t.priority} />}
                      {t.assignee_name && <span style={{ marginLeft: 'auto' }}><Avatar name={t.assignee_name} /></span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Gantt-style completion timeline. Rows grouped by project, bars filled by progress,
 * green diamond where a task was completed, red outline when late.
 */
export function Gantt({ tasks, projects, onOpen, groupBy = true }) {
  const [collapsed, setCollapsed] = useState({});
  const scroller = useRef(null);
  const t0 = todayISO();
  const { start, days } = useMemo(() => {
    const dates = tasks.flatMap((t) => [t.start_date, t.due_date, t.completed_at]).filter(Boolean).map((d) => String(d).slice(0, 10));
    dates.push(t0);
    const min = dates.reduce((a, b) => (a < b ? a : b));
    const max = dates.reduce((a, b) => (a > b ? a : b));
    const s = addDays(min, -3);
    return { start: s, days: Math.max(21, daysBetween(s, addDays(max, 4)) + 1) };
  }, [tasks, t0]);
  const pct = (iso) => (daysBetween(start, iso) / days) * 100;
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const trackW = el.scrollWidth - 260;
    el.scrollLeft = Math.max(0, (daysBetween(start, t0) / days) * trackW - (el.clientWidth - 260) * 0.3);
  }, [start, days, t0]);
  const dayCells = [];
  for (let i = 0; i < days; i++) {
    const iso = addDays(start, i);
    const d = new Date(iso + 'T00:00:00');
    dayCells.push({ iso, i, dow: d.getDay(), dom: d.getDate() });
  }
  const step = days > 120 ? 14 : days > 60 ? 7 : days > 30 ? 3 : 1;

  const groups = groupBy
    ? [...projects.filter((p) => tasks.some((t) => t.project_id === p.id)), ...(tasks.some((t) => !t.project_id) ? [{ id: null, name: 'No project', color: '#64748B' }] : [])]
      .map((p) => ({ p, tasks: tasks.filter((t) => (t.project_id ?? null) === p.id) }))
    : [{ p: null, tasks }];

  const Track = ({ children }) => (
    <div className="g-track">
      {dayCells.map((c) => <div key={c.i} className={`g-day ${c.dow === 1 ? 'week' : ''} ${c.dow === 0 || c.dow === 6 ? 'weekend' : ''}`} style={{ left: `${(c.i / days) * 100}%`, width: `${100 / days}%` }} />)}
      {children}
    </div>
  );

  const bar = (t) => {
    const s = String(t.start_date || t.due_date || t0).slice(0, 10);
    const e = String(t.due_date || t.start_date || t0).slice(0, 10);
    const left = pct(s);
    const width = Math.max((1 / days) * 100, pct(addDays(e, 1)) - left);
    const done = t.status === 'done';
    const late = !done && e < t0;
    const prog = done ? 100 : t.progress || 0;
    return (
      <>
        <div className={`g-bar ${done ? 'done' : ''} ${late ? 'late' : ''}`} style={{ left: `${left}%`, width: `${width}%` }} onClick={() => onOpen?.(t)}
          title={`${t.title}\n${dayMonth(s)} → ${dayMonth(e)} · ${prog}%${done ? ` · completed ${dayMonth(t.completed_at)}` : ''}`}>
          <div className="fill" style={{ width: `${prog}%` }} />
          <span className={`lbl ${prog < 35 ? 'dark' : ''}`}>{prog}%</span>
        </div>
        {done && t.completed_at && <div className="g-milestone" style={{ left: `${pct(String(t.completed_at).slice(0, 10)) + 100 / days / 2}%` }} title={`Completed ${dayMonth(t.completed_at)}`} />}
      </>
    );
  };

  return (
    <div className="gantt" ref={scroller}>
      <div className="gantt-inner" style={{ minWidth: 260 + days * (days > 90 ? 9 : 22) }}>
        <div className="g-row head">
          <div className="g-label small strong">Task</div>
          <div className="g-track">
            {dayCells.filter((c) => c.i % step === 0).map((c) => (
              <div key={c.i} className="g-scale" style={{ left: `${(c.i / days) * 100}%` }}>{c.dom === 1 || c.i === 0 || step >= 7 ? dayMonth(c.iso) : c.dom}</div>
            ))}
            {t0 >= start && <div className="g-today" style={{ left: `${pct(t0) + 100 / days / 2}%` }} />}
          </div>
        </div>
        {groups.map(({ p, tasks: list }) => {
          const key = p?.id ?? 'none';
          const isCollapsed = collapsed[key];
          const doneN = list.filter((t) => t.status === 'done').length;
          const avg = list.length ? list.reduce((a, t) => a + (t.status === 'done' ? 100 : t.progress || 0), 0) / list.length : 0;
          const s = list.map((t) => String(t.start_date || t.due_date || t0).slice(0, 10)).reduce((a, b) => (a < b ? a : b), '9999');
          const e = list.map((t) => String(t.due_date || t.start_date || t0).slice(0, 10)).reduce((a, b) => (a > b ? a : b), '0000');
          return (
            <div key={key}>
              {p && (
                <div className="g-row group">
                  <div className="g-label" style={{ cursor: 'pointer' }} onClick={() => setCollapsed({ ...collapsed, [key]: !isCollapsed })}>
                    {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    <i style={{ width: 10, height: 10, borderRadius: 3, background: p.color, flex: 'none' }} />
                    <span className="t strong">{p.name}</span>
                    <span className="tiny muted" style={{ marginLeft: 'auto' }}>{doneN}/{list.length}</span>
                  </div>
                  <Track>
                    {list.length > 0 && (
                      <div className="g-bar group-bar" style={{ left: `${pct(s)}%`, width: `${pct(addDays(e, 1)) - pct(s)}%`, background: '#E3E9F1', boxShadow: 'none' }} title={`${Math.round(avg)}% complete`}>
                        <div className="fill" style={{ width: `${avg}%`, background: p.color }} />
                      </div>
                    )}
                    {t0 >= start && <div className="g-today" style={{ left: `${pct(t0) + 100 / days / 2}%` }} />}
                  </Track>
                </div>
              )}
              {!isCollapsed && list.map((t) => (
                <div key={t.id} className="g-row">
                  <div className="g-label" style={{ paddingLeft: p ? 34 : 14, cursor: 'pointer' }} onClick={() => onOpen?.(t)}>
                    {t.status === 'done' ? <CheckCircle2 size={15} color="#16A34A" style={{ flex: 'none' }} /> : <span style={{ width: 15, height: 15, borderRadius: '50%', border: '2px solid #CBD3DC', flex: 'none' }} />}
                    <span className="t" style={{ textDecoration: t.status === 'done' ? 'line-through' : 'none', color: t.status === 'done' ? 'var(--muted)' : undefined }}>{t.title}</span>
                  </div>
                  <Track>
                    {bar(t)}
                    {t0 >= start && <div className="g-today" style={{ left: `${pct(t0) + 100 / days / 2}%` }} />}
                  </Track>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TaskList({ tasks, onOpen, onChanged }) {
  const t0 = todayISO();
  const toggle = async (e, t) => {
    e.stopPropagation();
    await api.put(`/tasks/${t.id}`, { status: t.status === 'done' ? 'in_progress' : 'done' });
    onChanged();
  };
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead><tr><th style={{ width: 36 }} /><th>Task</th><th>Project</th><th>Assignee</th><th>Due</th><th>Progress</th><th>Status</th></tr></thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id} className="click" onClick={() => onOpen(t)}>
              <td><Button size="sm" variant="ghost" icon={CheckCircle2} onClick={(e) => toggle(e, t)} style={{ color: t.status === 'done' ? 'var(--green)' : '#CBD3DC' }} aria-label="Toggle done" /></td>
              <td><div className="cell-title" style={{ textDecoration: t.status === 'done' ? 'line-through' : 'none' }}>{t.title}</div>{t.category_name && <div className="cell-sub">{t.category_name}</div>}</td>
              <td>{t.project_name && <span className="chip"><i style={{ background: t.project_color }} />{t.project_name}</span>}</td>
              <td className="small">{t.assignee_name || <span className="faint">—</span>}</td>
              <td className={`small ${t.status !== 'done' && t.due_date < t0 ? 'overdue' : 'muted'}`}>{t.status === 'done' ? `Done ${dayMonth(t.completed_at)}` : dayMonth(t.due_date)}</td>
              <td style={{ width: 120 }}><div className="bar"><i style={{ width: `${t.status === 'done' ? 100 : t.progress}%`, background: t.status === 'done' ? 'var(--green)' : undefined }} /></div></td>
              <td><StatusBadge status={t.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
