import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, X, Inbox, Loader2 } from 'lucide-react';
import { initials } from '../lib/format.js';

/* ---------------- toasts + confirm ---------------- */
const UiCtx = createContext(null);
export const useUi = () => useContext(UiCtx);

export function UiProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirm] = useState(null);
  const toast = useCallback((message, type = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);
  const confirm = useCallback((opts) => new Promise((resolve) => setConfirm({ ...opts, resolve })), []);
  const close = (v) => { confirmState?.resolve(v); setConfirm(null); };
  return (
    <UiCtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.type === 'error' ? <AlertCircle /> : <CheckCircle2 />}<span>{t.message}</span>
          </div>
        ))}
      </div>
      {confirmState && (
        <Modal title={confirmState.title || 'Are you sure?'} onClose={() => close(false)}
          footer={<>
            <Button onClick={() => close(false)}>Cancel</Button>
            <Button variant={confirmState.danger ? 'danger solid' : 'primary'} onClick={() => close(true)} autoFocus>{confirmState.confirmLabel || 'Confirm'}</Button>
          </>}>
          <p style={{ margin: 0 }} className="muted">{confirmState.message}</p>
        </Modal>
      )}
    </UiCtx.Provider>
  );
}

/* ---------------- primitives ---------------- */
export function Button({ variant = '', size, icon: Icon, children, loading, className = '', ...rest }) {
  const cls = ['btn', variant, size, !children && Icon ? 'icon' : '', className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} disabled={loading || rest.disabled} {...rest}>
      {loading ? <Loader2 style={{ animation: 'spin .7s linear infinite' }} /> : Icon && <Icon />}
      {children}
    </button>
  );
}

export function Badge({ tone = '', dot, children, className = '' }) {
  return <span className={`badge ${tone} ${className}`}>{dot && <span className="dot" />}{children}</span>;
}

const STATUS_TONES = {
  new: 'blue', contacted: 'violet', discovery: 'violet', qualified: 'amber', demo: 'blue', proposal: 'blue', concept: 'violet', negotiation: 'amber', won: 'green', lost: 'red',
  hot: 'red', warm: 'amber', cold: 'blue',
  draft: '', sent: 'blue', accepted: 'green', declined: 'red', expired: 'amber', confirmed: 'violet', invoiced: 'green', cancelled: 'red',
  unpaid: 'amber', partial: 'violet', paid: 'green', overdue: 'red',
  todo: '', in_progress: 'blue', review: 'violet', done: 'green',
  planning: 'violet', active: 'blue', on_hold: 'amber', completed: 'green', paused: 'amber',
  low: '', medium: 'blue', high: 'amber', urgent: 'red',
};
export const STATUS_LABELS = {
  in_progress: 'In progress', new: 'New enquiry', discovery: 'Discovery call', proposal: 'Proposal sent', concept: 'Concept & design', negotiation: 'Negotiation', on_hold: 'On hold', todo: 'To do', sale_order: 'Sale order', partial: 'Partly paid',
};
export const label = (s) => STATUS_LABELS[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '');
export function StatusBadge({ status }) {
  return <Badge tone={STATUS_TONES[status] ?? ''} dot>{label(status)}</Badge>;
}

export function Avatar({ name, size, tone }) {
  return <span className={`avatar ${size || ''} ${tone || ''}`}>{initials(name)}</span>;
}

export function Progress({ value, tone }) {
  return <div className={`bar ${tone || ''}`}><i style={{ width: `${Math.max(0, Math.min(100, value || 0))}%` }} /></div>;
}

export function Ring({ value = 0, size = 54, color = '#2F80ED' }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EEF1F5" strokeWidth="6" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * Math.min(100, value)) / 100} style={{ transition: 'stroke-dashoffset .5s' }} />
      </svg>
      <b>{Math.round(value)}%</b>
    </div>
  );
}

export function Empty({ icon: Icon = Inbox, title, children, action }) {
  return (
    <div className="empty">
      <div className="ico"><Icon /></div>
      {title && <h3>{title}</h3>}
      {children && <div className="small" style={{ maxWidth: 380, margin: '0 auto' }}>{children}</div>}
      {action && <div className="mt16">{action}</div>}
    </div>
  );
}

export const Loading = () => <div className="center-load"><div className="spinner" /></div>;

export function Card({ title, sub, actions, children, pad = true, className = '', ...rest }) {
  return (
    <section className={`card ${className}`} {...rest}>
      {(title || actions) && (
        <div className="card-head">
          <div>{title && <h3>{title}</h3>}{sub && <div className="sub">{sub}</div>}</div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {pad ? <div className="card-pad">{children}</div> : children}
    </section>
  );
}

/* ---------------- overlays ---------------- */
function useEscape(onClose) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
}

export function Modal({ title, sub, onClose, children, footer, wide }) {
  useEscape(onClose);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="ov-head">
          <div><h2>{title}</h2>{sub && <div className="sub">{sub}</div>}</div>
          <Button variant="ghost" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        <div className="ov-body">{children}</div>
        {footer && <div className="ov-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ title, sub, onClose, children, footer, wide }) {
  useEscape(onClose);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <aside className={`drawer ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="ov-head">
          <div><h2>{title}</h2>{sub && <div className="sub">{sub}</div>}</div>
          <Button variant="ghost" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        <div className="ov-body">{children}</div>
        {footer && <div className="ov-foot">{footer}</div>}
      </aside>
    </div>
  );
}

export function Menu({ trigger, children, align = 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="rel" ref={ref}>
      {trigger(() => setOpen((o) => !o))}
      {open && (
        <div className="menu" style={{ [align]: 0, top: 'calc(100% + 6px)' }} onClick={() => setOpen(false)}>{children}</div>
      )}
    </div>
  );
}

/* ---------------- form controls ---------------- */
export function Field({ label: text, required, hint, children, className = '' }) {
  return (
    <div className={`field ${className}`}>
      {text && <label>{text}{required && <span className="req">*</span>}</label>}
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Switch({ checked, onChange, label: text }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      {text && <span>{text}</span>}
    </label>
  );
}

export const COLORS = ['#2F80ED', '#0B2A4A', '#16A34A', '#F59E0B', '#DB2777', '#7C3AED', '#0891B2', '#DC2626', '#65A30D', '#64748B'];
export function ColorPicker({ value, onChange }) {
  return (
    <div className="color-dots">
      {COLORS.map((c) => (
        <button key={c} type="button" className={value === c ? 'on' : ''} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />
      ))}
    </div>
  );
}

export function Tabs({ value, onChange, items }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={value === it.value} className={`tab ${value === it.value ? 'on' : ''}`} onClick={() => onChange(it.value)}>
          {it.label}{it.count !== undefined && <span className="n">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Segmented({ value, onChange, items }) {
  return (
    <div className="btn-group">
      {items.map((it) => (
        <button key={it.value} className={value === it.value ? 'on' : ''} onClick={() => onChange(it.value)} title={it.label}>
          {it.icon && <it.icon />}{it.label}
        </button>
      ))}
    </div>
  );
}
