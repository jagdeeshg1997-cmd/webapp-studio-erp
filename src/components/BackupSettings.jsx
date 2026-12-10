import { useEffect, useRef, useState } from 'react';
import { CloudUpload, Download, Upload, CheckCircle2, AlertTriangle, ExternalLink, Unplug, RefreshCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { useFetch } from '../lib/store.jsx';
import { Button, Card, Field, Loading, Modal, useUi } from './ui.jsx';

const istTime = (sql) => sql ? new Date(sql.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

async function readBackupFile(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = gz
    ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    : new TextDecoder().decode(bytes);
  return JSON.parse(text);
}

export default function BackupSettings() {
  const { toast } = useUi();
  const { data: st, reload } = useFetch('/backup/status');
  const [busy, setBusy] = useState('');
  const [restore, setRestore] = useState(null);

  // Message after coming back from Google
  useEffect(() => {
    const m = new URLSearchParams(window.location.hash.split('?')[1] || '').get('msg');
    if (!m) return;
    toast(m === 'connected' ? 'Google Drive connected and the first backup is saved.' : m, m === 'connected' ? 'success' : 'error');
    window.history.replaceState(null, '', '#/settings/backup');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!st) return <Loading />;

  const backupNow = async () => {
    setBusy('run');
    try { const r = await api.post('/backup/run'); toast(`Backup saved to Google Drive (${kb(r.size)})`); } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); reload(); }
  };
  const disconnect = async () => {
    setBusy('dis');
    try { await api.post('/backup/google/disconnect'); toast('Google Drive disconnected. Automatic backups are paused.'); } finally { setBusy(''); reload(); }
  };

  return (
    <div className="stack">
      <Card title="Automatic backup to Google Drive" sub="Every night at 2:00 AM (IST) all ERP data is saved to your Google Drive. Nothing to remember. The last 30 backups are kept.">
        {!st.google_ready && (
          <div className="alert warn mb16"><AlertTriangle /><div>Google sign-in isn't set up on the server yet. Add the <b>GOOGLE_CLIENT_ID</b> and <b>GOOGLE_CLIENT_SECRET</b> secrets in Cloudflare (README → “Daily backup to Google Drive”). Use this as the redirect URI: <code>{st.redirect_uri}</code></div></div>
        )}
        {st.connected ? (
          <>
            <div className={`alert ${st.last_status === 'failed' ? 'error' : 'info'} mb16`}>
              {st.last_status === 'failed' ? <AlertTriangle /> : <CheckCircle2 />}
              <div>
                {st.last_status === 'failed'
                  ? <><b>The last backup failed</b> ({istTime(st.last_at)}): {st.last_error}</>
                  : st.last_at ? <><b>Last backup:</b> {istTime(st.last_at)} · {st.last_file} · {kb(st.last_size)}</> : 'Connected. The first backup runs tonight at 2:00 AM.'}
                <div className="small muted" style={{ marginTop: 4 }}>Saving to {st.account_email || 'your Google account'} → “Webapp Studio ERP Backups”</div>
              </div>
            </div>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              {st.folder_url && <a className="btn" href={st.folder_url} target="_blank" rel="noreferrer"><ExternalLink />Open backup folder</a>}
              <Button icon={RefreshCw} onClick={backupNow} loading={busy === 'run'}>Back up now</Button>
              <Button icon={Unplug} variant="ghost" onClick={disconnect} loading={busy === 'dis'}>Disconnect</Button>
            </div>
          </>
        ) : (
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <Button variant="primary" icon={CloudUpload} disabled={!st.google_ready} onClick={() => { window.location.href = '/api/backup/google/start'; }}>Connect Google Drive</Button>
            <span className="small muted">One-time sign-in with the Google account that should hold the backups. The ERP can only see the backup files it creates.</span>
          </div>
        )}
      </Card>

      <Card title="Download or restore" sub="Keep an extra copy on your computer, or bring the ERP back to an earlier backup.">
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <a className="btn" href="/api/backup/download"><Download />Download a backup now</a>
          <Button icon={Upload} variant="ghost" onClick={() => setRestore({})}>Restore from a backup file…</Button>
        </div>
      </Card>
      {restore && <RestoreDialog onClose={() => setRestore(null)} />}
    </div>
  );
}

function RestoreDialog({ onClose }) {
  const { toast } = useUi();
  const fileRef = useRef();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = async (f) => {
    setErr(''); setData(null);
    if (!f) return;
    try {
      const d = await readBackupFile(f);
      if (d?.format !== 'webapp-studio-erp-backup') throw new Error('This is not a Webapp Studio ERP backup file.');
      setData(d);
    } catch (e) { setErr(e.message.startsWith('This is') ? e.message : 'Could not read this file. Pick a .json.gz backup from the Drive folder.'); }
  };
  const counts = data ? ['clients', 'documents', 'payments', 'expenses', 'tasks', 'leads'].map((t) => `${(data.tables[t] || []).length} ${t}`).join(', ') : '';
  const go = async () => {
    setBusy(true);
    try {
      await api.post('/backup/restore', { confirm: typed, data });
      toast('Restored. Please sign in again.');
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <Modal title="Restore from a backup" sub="This replaces everything in the ERP with the backup's contents." onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="danger solid" disabled={!data || typed !== 'RESTORE'} loading={busy} onClick={go}>Replace all data</Button>
      </>}>
      <div className="stack">
        <div className="alert warn"><AlertTriangle /><div>Everything entered after this backup will be lost, and everyone is signed out. Download a backup first if you're unsure.</div></div>
        <Field label="Backup file (.json.gz)"><input ref={fileRef} type="file" accept=".gz,.json,application/gzip,application/json" className="input" onChange={(e) => pick(e.target.files[0])} /></Field>
        {err && <div className="alert error"><AlertTriangle />{err}</div>}
        {data && <div className="small">Backup from <b>{new Date(data.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</b>: {counts}.</div>}
        {data && <Field label="Type RESTORE to confirm"><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="RESTORE" /></Field>}
      </div>
    </Modal>
  );
}
