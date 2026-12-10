import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { MessageCircle, Mail, RotateCcw, Trash2, RefreshCw, Smartphone, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api.js';
import { shortDate } from '../lib/format.js';
import { Badge, Button, Card, Modal, useUi } from './ui.jsx';
import { useApp } from '../lib/store.jsx';

const PILL = { queued: ['amber', 'Waiting'], sending: ['blue', 'Sending'], sent: ['green', 'Sent'], failed: ['red', 'Failed'] };

export function SendHistory({ refType, refId, reloadKey }) {
  const { toast } = useUi();
  const [rows, setRows] = useState(null);
  const load = useCallback(() => api.get(`/outbox?ref_type=${refType}&ref_id=${refId}`).then(setRows).catch(() => setRows([])), [refType, refId]);
  useEffect(() => { load(); }, [load, reloadKey]);
  useEffect(() => {
    if (!rows?.some((r) => ['queued', 'sending'].includes(r.status))) return undefined;
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [rows, load]);
  if (!rows || rows.length === 0) return null;
  const retry = async (r) => { try { await api.post(`/outbox/${r.id}/retry`); toast('Trying again'); load(); } catch (e) { toast(e.message, 'error'); } };
  const remove = async (r) => { await api.del(`/outbox/${r.id}`); load(); };
  return (
    <Card title="Sent to client" pad={false}>
      <div className="mt8">
        {rows.map((r) => {
          const [tone, text] = PILL[r.status];
          return (
            <div key={r.id} className="list-row" style={{ alignItems: 'flex-start' }}>
              {r.channel === 'whatsapp' ? <MessageCircle size={16} color="#1FA855" style={{ marginTop: 3 }} /> : <Mail size={16} color="#2F80ED" style={{ marginTop: 3 }} />}
              <div className="grow">
                <div className="small strong ellipsis">{r.channel === 'whatsapp' ? `+${r.to_addr}` : r.to_addr}</div>
                <div className="cell-sub">{r.filename} · {shortDate(r.sent_at || r.created_at)}{r.user_name ? ` · ${r.user_name}` : ''}</div>
                {r.error && r.status !== 'sent' && <div className="tiny" style={{ color: 'var(--red)' }}>{r.error}</div>}
              </div>
              <Badge tone={tone} dot>{text}</Badge>
              {r.status === 'failed' && <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => retry(r)} aria-label="Retry" />}
              {['queued', 'failed'].includes(r.status) && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => remove(r)} aria-label="Cancel" />}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function useSendingStatus(interval = 20000) {
  const [s, setS] = useState(null);
  const load = useCallback(() => api.get('/sending/status').then(setS).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(load, interval);
    return () => clearInterval(t);
  }, [load, interval]);
  return [s, load];
}

function QrImage({ value }) {
  const [src, setSrc] = useState('');
  useEffect(() => { if (value) QRCode.toDataURL(value, { margin: 1, width: 280, color: { dark: '#0B2A4A' } }).then(setSrc); }, [value]);
  return src ? <img src={src} alt="WhatsApp link QR code" style={{ width: 240, height: 240, display: 'block', borderRadius: 12, border: '1px solid var(--line)' }} /> : null;
}

/** WhatsApp link status, QR and re-link; used in the header popup and in Settings. */
export function WhatsAppPanel({ status, reload }) {
  const { isAdmin } = useApp();
  const { toast, confirm } = useUi();
  const wa = status?.whatsapp;
  if (!wa) return <div className="small muted">Checking…</div>;
  const relink = async () => {
    if (!(await confirm({ title: 'Link a different WhatsApp?', message: 'This unlinks the current number and shows a new QR code to scan.', confirmLabel: 'Re-link' }))) return;
    await api.post('/sending/whatsapp/relink');
    toast('Re-linking. A new QR code appears in a few seconds.');
    setTimeout(reload, 6000);
  };
  if (!wa.configured) {
    return (
      <div className="stack">
        <div className="alert warn"><AlertTriangle /><div>WhatsApp sending needs a one-time setup: set the <b>WA_BRIDGE_TOKEN</b> secret in Cloudflare, then run the WhatsApp helper on your laptop. The steps are in the README under “WhatsApp sending”.</div></div>
      </div>
    );
  }
  if (!wa.online) {
    return (
      <div className="stack">
        <div className="alert warn"><AlertTriangle /><div>The WhatsApp helper is offline{wa.last_seen ? ` (last seen ${new Date(wa.last_seen.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })})` : ''}. Start <b>Start WhatsApp Helper.bat</b> on your laptop and keep its window open. Messages wait in the queue until then.</div></div>
        {wa.pending > 0 && <div className="small">{wa.pending} message{wa.pending > 1 ? 's' : ''} waiting to send.</div>}
      </div>
    );
  }
  return (
    <div className="stack">
      {wa.state === 'connected' ? (
        <div className="alert info"><CheckCircle2 /><div><b>WhatsApp connected</b>{wa.linked_as ? ` as +${wa.linked_as}` : ''}. Invoice PDFs go out from this number.</div></div>
      ) : wa.state === 'needs_qr' && wa.qr ? (
        <div className="row wrap" style={{ gap: 24, alignItems: 'flex-start' }}>
          <QrImage value={wa.qr} />
          <div className="stack grow" style={{ gap: 8, minWidth: 220 }}>
            <h3 style={{ fontSize: 16 }}>Link your WhatsApp</h3>
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
              <li>Open WhatsApp on the studio phone.</li>
              <li>Tap <b>⋮ Menu</b> (or Settings) → <b>Linked devices</b>.</li>
              <li>Tap <b>Link a device</b> and scan this code.</li>
            </ol>
            <div className="tiny muted">The code refreshes by itself. This window turns green once linked.</div>
          </div>
        </div>
      ) : (
        <div className="alert info"><RefreshCw style={{ animation: 'spin 1.2s linear infinite' }} />Connecting to WhatsApp…</div>
      )}
      <div className="row wrap small">
        <span className="muted">Waiting: <b>{wa.pending}</b> · Failed: <b style={{ color: wa.failed ? 'var(--red)' : undefined }}>{wa.failed}</b></span>
        <div className="grow" />
        <Button size="sm" icon={RefreshCw} onClick={reload}>Refresh</Button>
        {isAdmin && <Button size="sm" icon={Smartphone} onClick={relink}>Link a different number</Button>}
      </div>
    </div>
  );
}

export function WhatsAppBadge() {
  const [open, setOpen] = useState(false);
  const [status, reload] = useSendingStatus(open ? 4000 : 20000);
  const wa = status?.whatsapp;
  if (!wa) return null;
  const tone = !wa.configured ? '' : wa.state === 'connected' ? 'green' : wa.online && wa.state !== 'offline' ? 'amber' : 'red';
  const text = !wa.configured ? 'WhatsApp not set up' : wa.state === 'connected' ? 'WhatsApp connected' : wa.online ? 'Link WhatsApp' : 'WhatsApp not in sync';
  return (
    <>
      <button className={`badge ${tone} hide-sm`} style={{ border: 0, cursor: 'pointer', padding: '6px 12px', fontSize: 12.5 }} onClick={() => setOpen(true)}>
        <span className="dot" />{text}{wa.pending > 0 ? ` · ${wa.pending} waiting` : ''}
      </button>
      {open && (
        <Modal title="WhatsApp" sub="Invoice PDFs are sent from your linked WhatsApp number." onClose={() => setOpen(false)} wide>
          <WhatsAppPanel status={status} reload={reload} />
        </Modal>
      )}
    </>
  );
}
