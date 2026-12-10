import { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { Button, Field, Switch } from '../components/ui.jsx';

export function AuthScreen({ needsSetup, onDone }) {
  const [f, setF] = useState({ name: '', email: '', password: '', demo: true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await api.post(needsSetup ? '/auth/setup' : '/auth/login', f);
      onDone();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <div className="auth-art">
        <img src="/logo-reverse.svg" alt="Webapp Studio" style={{ height: 40, width: 'auto', alignSelf: 'flex-start', position: 'relative' }} />
        <div style={{ position: 'relative' }}>
          <h2>Leads, projects and billing for Webapp Studio, in one place.</h2>
          <div className="auth-feats">
            {['Track enquiries from first call to signed quotation', 'Plan tasks on a live project timeline', 'Quotations, sale orders and invoices in your brand',
              'Monthly service subscriptions that bill on time', 'Client portal for active projects'].map((x) => <div key={x}><CheckCircle2 />{x}</div>)}
          </div>
        </div>
        <p style={{ position: 'relative', fontSize: 12.5 }}>Webapp Studio · Hosur, Tamil Nadu</p>
        <img className="auth-mark" src="/icon.svg" alt="" />
      </div>
      <div className="auth-form">
        <form onSubmit={submit}>
          <img src="/icon.svg" alt="" style={{ width: 44, height: 44 }} />
          <div>
            <h1 style={{ fontSize: 24 }}>{needsSetup ? 'Set up your workspace' : 'Welcome back'}</h1>
            <p className="muted" style={{ margin: '4px 0 0' }}>{needsSetup ? 'Create the admin account. You can add staff and client logins later.' : 'Sign in to continue.'}</p>
          </div>
          {err && <div className="alert error"><AlertCircle />{err}</div>}
          {needsSetup && <Field label="Your name" required><input className="input" value={f.name} onChange={set('name')} required autoFocus /></Field>}
          <Field label="Email" required><input className="input" type="email" value={f.email} onChange={set('email')} required autoFocus={!needsSetup} autoComplete="username" /></Field>
          <Field label="Password" required hint={needsSetup ? 'At least 8 characters.' : undefined}>
            <input className="input" type="password" value={f.password} onChange={set('password')} required minLength={needsSetup ? 8 : undefined} autoComplete={needsSetup ? 'new-password' : 'current-password'} />
          </Field>
          {needsSetup && <Switch checked={f.demo} onChange={(v) => setF({ ...f, demo: v })} label="Load demo data to try things out (clear it in one click later)" />}
          <Button variant="primary" type="submit" loading={busy} style={{ padding: '11px 14px' }}>{needsSetup ? 'Create workspace' : 'Sign in'}</Button>
        </form>
      </div>
    </div>
  );
}
