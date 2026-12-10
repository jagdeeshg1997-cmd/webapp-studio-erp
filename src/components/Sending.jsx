import { useCallback, useEffect, useState } from 'react';
import { Mail, RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { shortDate } from '../lib/format.js';
import { Badge, Button, Card, useUi } from './ui.jsx';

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
    <Card title="Emailed to client" pad={false}>
      <div className="mt8">
        {rows.map((r) => {
          const [tone, text] = PILL[r.status];
          return (
            <div key={r.id} className="list-row" style={{ alignItems: 'flex-start' }}>
              <Mail size={16} color="#2F80ED" style={{ marginTop: 3 }} />
              <div className="grow">
                <div className="small strong ellipsis">{r.to_addr}</div>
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

