// Project page: the stage tracker with its Build checklist, and the updates feed.
import { useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { dayMonth } from '../lib/format.js';
import { STAGES, BUILD_STEPS, DONE, stageIndex, stageName } from '../../shared/workflow.js';
import { Badge, Button, Card, useUi } from './ui.jsx';

const buildCount = (p) => BUILD_STEPS.filter((s) => p.build_steps?.[s.id]).length;

/** Small version for the project cards. */
export function StageBar({ project: p }) {
  const at = stageIndex(p.stage);
  return (
    <div>
      <div className="row between small"><span className="strong">{stageName(p.stage)}</span>
        <span className="muted">{p.stage === 'build' ? `${buildCount(p)} of ${BUILD_STEPS.length} build steps` : at < STAGES.length ? `Stage ${at + 1} of ${STAGES.length}` : 'All stages finished'}</span></div>
      <div className="stage-bar" aria-hidden>{STAGES.map((s, i) => <i key={s.id} className={i < at ? 'done' : i === at ? 'now' : ''} />)}</div>
    </div>
  );
}

export function Workflow({ project: p, onChanged, onComplete }) {
  const { toast, confirm } = useUi();
  const [busy, setBusy] = useState(false);
  const at = stageIndex(p.stage);
  const delivered = p.stage === DONE;
  const next = STAGES[at + 1]?.id || DONE;

  const send = async (path, body) => {
    setBusy(true);
    try { await api.post(`/projects/${p.id}/${path}`, body); return true; } catch (e) { toast(e.message, 'error'); return false; } finally { await onChanged(); setBusy(false); }
  };
  const finish = async () => {
    const left = BUILD_STEPS.filter((s) => !p.build_steps?.[s.id]).map((s) => s.name);
    if (p.stage === 'build' && left.length && !(await confirm({ title: 'Finish Build?', message: `Not ticked yet: ${left.join(', ')}. You can still tick them later.`, confirmLabel: 'Finish Build' }))) return;
    if (!(await send('stage', { stage: next }))) return;
    if (next !== DONE) return toast(`Now in ${stageName(next)}`);
    toast('Delivered');
    if (['completed', 'cancelled'].includes(p.status)) return;
    if (await confirm({ title: 'Mark the project completed too?', message: 'It moves to the Completed tab. The client portal closes if this is the client’s last open project.', confirmLabel: 'Mark completed' })) onComplete();
  };
  const jump = async (s, i) => {
    if (i === at) return;
    if (await confirm({ title: `Move to ${s.name}?`, message: i < at ? `${s.name} and the stages after it will show as not finished.` : 'The stages before it will show as finished.', confirmLabel: `Move to ${s.name}` })) await send('stage', { stage: s.id });
  };

  return (
    <Card className="mb16" title="Workflow" sub={delivered ? 'All stages finished' : `Now in ${stageName(p.stage)}`}
      actions={delivered ? <Badge tone="green" dot>Delivered</Badge>
        : <Button variant="primary" icon={Check} loading={busy} onClick={finish}>{p.stage === 'delivery' ? 'Mark delivered' : `Finish ${stageName(p.stage)}`}</Button>}>
      <ol className="wf">
        {STAGES.map((s, i) => {
          const state = i < at ? 'done' : i === at ? 'now' : '';
          const date = p.stage_log?.[s.id];
          return (
            <li key={s.id} className={`wf-stage ${state}`} style={{ '--i': i + 1 }} aria-current={state === 'now' ? 'step' : undefined}>
              <button type="button" disabled={busy} onClick={() => jump(s, i)}>
                <span className="wf-dot">{i < at ? <Check /> : i + 1}</span>
                <span className="wf-name">{s.name}</span>
                <span className="wf-date">{i < at ? (date ? dayMonth(date) : 'Done') : i === at ? 'In progress' : ''}</span>
              </button>
              {s.id === 'build' && (
                <div className="wf-build" role="group" aria-label="Build checklist">
                  <span className="wf-build-head">Build checklist <b>{buildCount(p)}/{BUILD_STEPS.length}</b></span>
                  {BUILD_STEPS.map((b) => {
                    const on = p.build_steps?.[b.id];
                    return (
                      <label key={b.id} className={`wf-step ${on ? 'on' : ''}`} title={on ? `Done ${dayMonth(on)}` : undefined}>
                        <input type="checkbox" checked={!!on} disabled={busy} onChange={(e) => send('build', { step: b.id, done: e.target.checked })} />{b.name}
                      </label>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

const when = (at) => new Date(`${at.replace(' ', 'T')}Z`).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export function Updates({ projectId, updates, onChanged }) {
  const { toast, confirm } = useUi();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const add = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try { await api.post(`/projects/${projectId}/updates`, { body: text }); setText(''); await onChanged(); } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };
  const remove = async (u) => {
    if (!(await confirm({ title: 'Delete this update?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return;
    try { await api.del(`/projects/${projectId}/updates/${u.id}`); await onChanged(); } catch (err) { toast(err.message, 'error'); }
  };
  const shown = all ? updates : updates.slice(0, 8);
  return (
    <Card title="Updates">
      <form onSubmit={add} className="upd-form">
        <textarea className="textarea" rows={2} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} placeholder="What happened on this project?" aria-label="New update"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(e); }} />
        <Button type="submit" variant="primary" loading={busy} disabled={busy || !text.trim()}>Add update</Button>
      </form>
      {updates.length === 0 ? <div className="small muted mt16">No updates yet. Stage changes are added here by themselves.</div> : (
        <div className="activity mt16">
          {shown.map((u) => (
            <div key={u.id} className={`act upd ${u.kind}`}>
              <div className="when">{u.user_name ? `${u.user_name} · ` : ''}{when(u.created_at)}</div>
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div className="grow upd-body">{u.kind === 'stage' && <CheckCircle2 size={14} />}{u.body}</div>
                {u.kind === 'note' && <button type="button" className="upd-del" onClick={() => remove(u)} aria-label="Delete this update"><Trash2 size={14} /></button>}
              </div>
            </div>
          ))}
          {updates.length > shown.length && <Button size="sm" variant="ghost" onClick={() => setAll(true)}>Show all {updates.length} <ArrowRight /></Button>}
        </div>
      )}
    </Card>
  );
}
