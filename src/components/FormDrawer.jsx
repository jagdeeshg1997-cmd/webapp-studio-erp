import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Drawer, Field, Button, Switch, ColorPicker, useUi } from './ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';

/** Custom fields added in Settings → Custom fields, stored in row.extra */
export function CustomFieldInputs({ module, extra = {}, onChange }) {
  const { fields } = useApp();
  const list = fields(module);
  if (!list.length) return null;
  const set = (k, v) => onChange({ ...extra, [k]: v });
  return (
    <>
      <div className="form-section">More details</div>
      {list.map((f) => {
        const k = `cf_${f.id}`;
        const v = extra[k] ?? '';
        let input;
        if (f.type === 'select') {
          input = (
            <select className="select" value={v} onChange={(e) => set(k, e.target.value)} required={!!f.required}>
              <option value="">Select…</option>
              {String(f.options || '').split(',').map((o) => o.trim()).filter(Boolean).map((o) => <option key={o}>{o}</option>)}
            </select>
          );
        } else if (f.type === 'textarea') {
          input = <textarea className="textarea" value={v} onChange={(e) => set(k, e.target.value)} required={!!f.required} />;
        } else {
          input = <input className="input" type={f.type} value={v} onChange={(e) => set(k, e.target.value)} required={!!f.required} />;
        }
        return <Field key={f.id} label={f.label} required={!!f.required} className={f.type === 'textarea' ? 'full' : ''}>{input}</Field>;
      })}
    </>
  );
}

export function CustomFieldValues({ module, extra = {} }) {
  const { fields } = useApp();
  const list = fields(module).filter((f) => extra[`cf_${f.id}`]);
  if (!list.length) return null;
  return list.map((f) => (
    <div key={f.id} className="row between small" style={{ padding: '4px 0' }}>
      <span className="muted">{f.label}</span><span>{extra[`cf_${f.id}`]}</span>
    </div>
  ));
}

export function FieldInput({ f, value, onChange, values }) {
  const { lookups, cats } = useApp();
  const common = { value: value ?? '', onChange: (e) => onChange(e.target.value), required: f.required, placeholder: f.placeholder };
  switch (f.type) {
    case 'textarea': return <textarea className="textarea" {...common} />;
    case 'select':
      return (
        <select className="select" {...common}>
          {!f.required && <option value="">{f.empty || 'Select…'}</option>}
          {f.options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
        </select>
      );
    case 'category':
      return (
        <select className="select" {...common}>
          <option value="">{f.empty || 'No category'}</option>
          {cats(f.module).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      );
    case 'client':
      return (
        <select className="select" {...common}>
          <option value="">{f.empty || 'Select client…'}</option>
          {lookups.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      );
    case 'project':
      return (
        <select className="select" {...common}>
          <option value="">{f.empty || 'No project'}</option>
          {lookups.projects.filter((p) => !f.clientField || !values[f.clientField] || p.client_id === Number(values[f.clientField]))
            .map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      );
    case 'user':
      return (
        <select className="select" {...common}>
          <option value="">{f.empty || 'Unassigned'}</option>
          {lookups.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      );
    case 'color': return <ColorPicker value={value} onChange={onChange} />;
    case 'switch': return <Switch checked={!!value} onChange={onChange} label={f.switchLabel} />;
    case 'number': return <input className="input num" type="number" step={f.step || 'any'} min={f.min} {...common} />;
    default: return <input className="input" type={f.type || 'text'} {...common} />;
  }
}

/**
 * Generic create/edit drawer.
 * schema: [{ name, label, type, required, full, options, module, hint }] or { section: 'Title' }
 */
export function FormDrawer({ title, resource, schema, initial, module, onClose, onSaved, wide, transform, deletable = true, extraFooter, top }) {
  const { toast, confirm } = useUi();
  const { refresh } = useApp();
  const [values, setValues] = useState(() => ({ extra: {}, ...initial }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const editing = !!initial?.id;
  const set = (k, v) => setValues((s) => ({ ...s, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = transform ? transform(values) : values;
      const saved = editing ? await api.put(`/${resource}/${initial.id}`, body) : await api.post(`/${resource}`, body);
      toast(editing ? 'Changes saved' : 'Created');
      refresh();
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api.del(`/${resource}/${initial.id}`);
      toast('Deleted');
      refresh();
      onSaved?.(null);
      onClose();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <Drawer title={title || (editing ? 'Edit' : 'New')} onClose={onClose} wide={wide}
      footer={<>
        {editing && deletable && <Button variant="danger" icon={Trash2} className="left" onClick={remove}>Delete</Button>}
        {extraFooter}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" form="form-drawer" loading={saving}>{editing ? 'Save changes' : 'Create'}</Button>
      </>}>
      <form id="form-drawer" className="form-grid" onSubmit={submit}>
        {error && <div className="alert error full">{error}</div>}
        {top && <div className="full">{top((patch) => setValues((s) => ({ ...s, ...patch })), values)}</div>}
        {schema.map((f, i) => f.section
          ? <div key={i} className="form-section">{f.section}</div>
          : (
            <Field key={f.name} label={f.label} required={f.required} hint={f.hint} className={f.full ? 'full' : ''}>
              <FieldInput f={f} value={values[f.name]} values={values} onChange={(v) => set(f.name, v)} />
            </Field>
          ))}
        {module && <CustomFieldInputs module={module} extra={values.extra || {}} onChange={(x) => set('extra', x)} />}
      </form>
    </Drawer>
  );
}
