import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, FileText, Pencil, Printer, Send, Download, ArrowRightLeft, IndianRupee, Trash2, MoreHorizontal, Link2, Check, X, Ban, ExternalLink } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, shortDate, todayISO } from '../lib/format.js';
import { Button, Card, Loading, Empty, StatusBadge, Tabs, Menu, useUi, label } from '../components/ui.jsx';
import DocumentSheet from '../components/DocumentSheet.jsx';
import ShareDialog from '../components/ShareDialog.jsx';
import { PaymentForm } from './Payments.jsx';
import { makePdf, downloadFile } from '../lib/pdf.js';
import { messageVars } from '../lib/template.js';
import { SendHistory } from '../components/Sending.jsx';
import { DOC_LABELS } from '../../shared/calc.js';

const STATE_TABS = {
  quotation: ['all', 'draft', 'sent', 'accepted', 'declined', 'expired'],
  sale_order: ['all', 'draft', 'confirmed', 'invoiced', 'cancelled'],
  invoice: ['all', 'draft', 'unpaid', 'partial', 'overdue', 'paid', 'cancelled'],
};

export function DocumentList({ type, query = {} }) {
  const { data } = useFetch(`/documents?type=${type}`);
  const [tab, setTab] = useState(query.state || 'all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => (data || []).filter((d) => (tab === 'all' || d.state === tab)
    && `${d.number} ${d.client_name || ''} ${d.title || ''}`.toLowerCase().includes(q.toLowerCase())), [data, tab, q]);
  if (!data) return <Loading />;
  const title = { quotation: 'Quotations', sale_order: 'Sale Orders', invoice: 'Invoices' }[type];
  const total = rows.reduce((a, d) => a + d.total, 0);
  const due = rows.reduce((a, d) => a + (d.type === 'invoice' && !['draft', 'cancelled'].includes(d.state) ? Math.max(0, d.balance) : 0), 0);
  return (
    <>
      <div className="page-head">
        <div><h1>{title}</h1><p>{rows.length} shown · {money(total)}{type === 'invoice' ? ` · ${money(due)} to collect` : ''}</p></div>
        <Button variant="primary" icon={Plus} onClick={() => go(`/doc/new?type=${type}`)}>New {DOC_LABELS[type].toLowerCase()}</Button>
      </div>
      <Card pad={false}>
        <div className="toolbar">
          <Tabs value={tab} onChange={setTab} items={STATE_TABS[type].map((s) => ({ value: s, label: s === 'all' ? 'All' : label(s), count: s === 'all' ? data.length : data.filter((d) => d.state === s).length }))} />
          <div className="grow" />
          <div className="search" style={{ maxWidth: 260 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number or client…" /></div>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Number</th><th className="hide-sm">Client</th><th className="hide-sm">Date</th><th className="hide-sm">{type === 'quotation' ? 'Valid until' : type === 'invoice' ? 'Due' : 'Delivery'}</th><th className="num">Total</th>{type === 'invoice' && <th className="num">Balance</th>}<th>Status</th></tr></thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className="click" onClick={() => go(`/doc/${d.id}`)}>
                  <td><div className="cell-title">{d.number}</div>{d.title && <div className="cell-sub hide-sm">{d.title}</div>}<div className="cell-sub show-sm">{d.client_name} · {shortDate(d.date)}</div></td>
                  <td className="hide-sm">{d.client_name}</td>
                  <td className="muted hide-sm">{shortDate(d.date)}</td>
                  <td className={`muted hide-sm ${d.state === 'overdue' ? 'overdue' : ''}`}>{shortDate(d.due_date)}</td>
                  <td className="num strong">{money(d.total)}</td>
                  {type === 'invoice' && <td className="num">{d.state === 'paid' ? <span className="faint">—</span> : money(d.balance)}</td>}
                  <td><StatusBadge status={d.state} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <Empty icon={FileText} title={`No ${title.toLowerCase()} here`} action={<Button variant="primary" icon={Plus} onClick={() => go(`/doc/new?type=${type}`)}>Create one</Button>} />}
        </div>
      </Card>
    </>
  );
}

/** Scales the 794px sheet to fit its container. */
export function ScaledSheet({ children, maxScale = 1 }) {
  const ref = useRef(null);
  const inner = useRef(null);
  const [scale, setScale] = useState(1);
  const [h, setH] = useState(1123);
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const w = ref.current?.clientWidth || 794;
      const s = Math.min(maxScale, w / 794);
      setScale(s);
      setH((inner.current?.offsetHeight || 1123) * s);
    });
    ro.observe(ref.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, [maxScale]);
  return (
    <div ref={ref} style={{ width: '100%', height: h, overflow: 'hidden' }}>
      <div ref={inner} className="doc-scale sheet" style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>{children}</div>
    </div>
  );
}

export function DocumentView({ id }) {
  const { settings, isAdmin } = useApp();
  const { toast, confirm } = useUi();
  const { data: doc, reload } = useFetch(`/documents/${id}`);
  const [share, setShare] = useState(false);
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sentKey, setSentKey] = useState(0);
  const pdfRef = useRef(null);
  if (!doc) return <Loading />;

  const kind = DOC_LABELS[doc.type];
  const link = `${window.location.origin}/share/d/${doc.share_token}`;
  const markSent = async () => { if (doc.status === 'draft') { await api.post(`/documents/${doc.id}/sent`); reload(); } };
  const setStatus = async (status) => { await api.put(`/documents/${doc.id}`, { status }); toast(`Marked as ${label(status).toLowerCase()}`); reload(); };
  const convert = async (to) => {
    const r = await api.post(`/documents/${doc.id}/convert`, { to });
    toast(`${DOC_LABELS[to]} created`);
    go(`/doc/${r.id}/edit`);
  };
  const remove = async () => {
    if (!(await confirm({ title: `Delete ${doc.number}?`, message: 'This removes the document permanently. Numbering will continue from the highest number.', confirmLabel: 'Delete', danger: true }))) return;
    try { await api.del(`/documents/${doc.id}`); toast('Deleted'); go(`/${doc.type === 'sale_order' ? 'sale-orders' : doc.type + 's'}`); } catch (e) { toast(e.message, 'error'); }
  };
  const download = async () => {
    setBusy(true);
    try { downloadFile(await makePdf(pdfRef.current, `${doc.number}.pdf`)); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const copyLink = async () => {
    await markSent();
    await navigator.clipboard?.writeText(link);
    toast('Client link copied');
  };
  const listPath = `/${doc.type === 'sale_order' ? 'sale-orders' : doc.type + 's'}`;

  return (
    <>
      <div className="crumbs"><a href={`#${listPath}`}>{kind}s</a> / <span>{doc.number}</span></div>
      <div className="page-head">
        <div className="row">
          <div><h1>{doc.number}</h1><p>{doc.client_name} · {shortDate(doc.date)}</p></div>
          <StatusBadge status={doc.state} />
        </div>
        <div className="page-actions">
          <Button icon={Pencil} onClick={() => go(`/doc/${doc.id}/edit`)}>Edit</Button>
          <Button icon={Download} onClick={download} loading={busy}>PDF</Button>
          <Button icon={Printer} onClick={() => window.print()} className="hide-sm">Print</Button>
          {doc.type === 'invoice' && !['paid', 'cancelled', 'draft'].includes(doc.state) && <Button icon={IndianRupee} onClick={() => setPaying(true)}>Record payment</Button>}
          {doc.type === 'sale_order' && doc.status === 'confirmed' && doc.balance > 0 && <Button icon={IndianRupee} onClick={() => setPaying(true)}>Record advance</Button>}
          <Button variant="primary" icon={Send} onClick={() => setShare(true)}>Send</Button>
          <Menu trigger={(t) => <Button icon={MoreHorizontal} onClick={t} aria-label="More" />}>
            {doc.type === 'quotation' && <button onClick={() => convert('sale_order')}><ArrowRightLeft />Convert to sale order</button>}
            {doc.type !== 'invoice' && <button onClick={() => convert('invoice')}><ArrowRightLeft />Convert to invoice</button>}
            <button onClick={copyLink}><Link2 />Copy client link</button>
            {doc.status !== 'draft' && <button onClick={() => window.open(link, '_blank')}><ExternalLink />Open client view</button>}
            <hr />
            {doc.type === 'quotation' && <button onClick={() => setStatus('accepted')}><Check />Mark accepted</button>}
            {doc.type === 'quotation' && <button onClick={() => setStatus('declined')}><X />Mark declined</button>}
            {doc.type === 'sale_order' && <button onClick={() => setStatus('confirmed')}><Check />Mark confirmed</button>}
            {doc.status === 'draft' && <button onClick={markSent}><Send />Mark as sent</button>}
            {doc.type !== 'quotation' && doc.status !== 'cancelled' && <button onClick={() => setStatus('cancelled')}><Ban />Cancel {kind.toLowerCase()}</button>}
            {(isAdmin || doc.status === 'draft') && <><hr /><button onClick={remove} style={{ color: 'var(--red)' }}><Trash2 />Delete</button></>}
          </Menu>
        </div>
      </div>

      <div className="doc-layout">
        <div className="doc-stage">
          <div style={{ width: '100%', maxWidth: 794 }}>
            <ScaledSheet><DocumentSheet doc={doc} client={doc.client} settings={settings} /></ScaledSheet>
          </div>
        </div>
        <div className="stack">
          <Card title="Summary">
            <div className="totals">
              <span className="muted">Subtotal</span><span className="right mono">{money(doc.subtotal)}</span>
              {doc.discount > 0 && <><span className="muted">Discount</span><span className="right mono">− {money(doc.discount)}</span></>}
              {doc.tax_total > 0 && <><span className="muted">GST</span><span className="right mono">{money(doc.tax_total)}</span></>}
              <span className="grand">Total</span><span className="grand right mono">{money(doc.total)}</span>
              {(doc.type === 'invoice' || (doc.type === 'sale_order' && doc.paid > 0)) && <>
                <span className="muted">Received</span><span className="right mono">{money(doc.paid)}</span>
                <span className="strong">Balance</span><span className="right mono strong">{money(Math.max(0, doc.balance))}</span>
              </>}
            </div>
            {doc.sent_at && <div className="small muted mt16">Sent {shortDate(doc.sent_at)}</div>}
            {doc.state === 'expired' && <div className="alert warn mt16">This quotation passed its valid-until date.</div>}
          </Card>
          {(doc.type === 'invoice' || (doc.type === 'sale_order' && doc.payments.length > 0)) && (
            <Card title="Payments" pad={false} actions={!['paid', 'cancelled'].includes(doc.state) && <Button size="sm" icon={Plus} onClick={() => setPaying(true)}>Add</Button>}>
              <div className="mt8">
                {doc.payments.length === 0 && <div className="small muted" style={{ padding: '4px 20px 16px' }}>No payments recorded yet.</div>}
                {doc.payments.map((p) => (
                  <div key={p.id} className="list-row click" onClick={() => go(`/receipt/${p.id}`)}>
                    <div className="grow"><div className="cell-title">{money(p.amount)}</div><div className="cell-sub">{p.number} · {shortDate(p.date)} · {p.mode.toUpperCase()}</div></div>
                  </div>
                ))}
              </div>
            </Card>
          )}
          {(doc.source || doc.children.length > 0) && (
            <Card title="Linked documents">
              <div className="stack" style={{ gap: 8 }}>
                {doc.source && <a href={`#/doc/${doc.source.id}`} className="row small"><ArrowRightLeft size={14} />From {DOC_LABELS[doc.source.type]} {doc.source.number}</a>}
                {doc.children.map((ch) => <a key={ch.id} href={`#/doc/${ch.id}`} className="row small"><ArrowRightLeft size={14} />{DOC_LABELS[ch.type]} {ch.number}</a>)}
              </div>
            </Card>
          )}
          <SendHistory refType="document" refId={doc.id} reloadKey={sentKey} />
          {doc.state === 'draft' && <div className="alert info">This is a draft. Press Send to deliver the PDF to the client on WhatsApp or email.</div>}
          {doc.due_date && doc.type === 'invoice' && doc.due_date < todayISO() && doc.state === 'overdue' && <div className="alert warn">Payment was due on {shortDate(doc.due_date)}.</div>}
        </div>
      </div>

      <div className="print-area" style={{ position: 'fixed', left: -10000, top: 0, pointerEvents: 'none' }} aria-hidden>
        <div ref={pdfRef}><DocumentSheet doc={doc} client={doc.client} settings={settings} /></div>
      </div>

      {share && (
        <ShareDialog refType="document" refId={doc.id} type={doc.type} number={doc.number} client={doc.client}
          vars={messageVars({ doc, client: doc.client, settings })} getElement={() => pdfRef.current} settings={settings}
          onSent={() => { setSentKey((k) => k + 1); reload(); }} onMarkSent={markSent} onClose={() => setShare(false)} />
      )}
      {paying && <PaymentForm direction="in" initial={{ document_id: doc.id, client_id: doc.client_id, amount: Math.max(0, doc.balance), category_id: '' }}
        onClose={() => setPaying(false)} onSaved={() => reload()} />}
    </>
  );
}
