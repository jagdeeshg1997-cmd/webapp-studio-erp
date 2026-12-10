import { settingsFor } from '../lib/branch.js';
import { useEffect, useRef, useState } from 'react';
import { Download, Phone, MessageCircle, Printer } from 'lucide-react';
import { money, cleanPhone } from '../lib/format.js';
import { Button, Loading, useUi } from '../components/ui.jsx';
import DocumentSheet, { ReceiptSheet } from '../components/DocumentSheet.jsx';
import { ScaledSheet } from './Documents.jsx';
import { makePdf, downloadFile } from '../lib/pdf.js';
import { DOC_LABELS } from '../../shared/calc.js';

function PublicFrame({ settings, number, children, sheet, summary }) {
  const { toast } = useUi();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const b = settings.business;
  const download = async () => {
    setBusy(true);
    try { downloadFile(await makePdf(ref.current, `${number}.pdf`)); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div style={{ minHeight: '100%', background: '#DDE3EA' }}>
      <header className="public-top">
        <img src="/logo-reverse.svg" alt={b.name} />
        <div className="row">
          {b.phone && <a className="btn sm wa hide-sm" href={`https://wa.me/${cleanPhone(b.whatsapp || b.phone)}?text=${encodeURIComponent(`Hi, regarding ${number}`)}`} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp us</a>}
          <Button size="sm" icon={Printer} onClick={() => window.print()} className="hide-sm">Print</Button>
          <Button size="sm" variant="primary" icon={Download} onClick={download} loading={busy}>Download PDF</Button>
        </div>
      </header>
      <div style={{ maxWidth: 860, margin: '0 auto', padding: '28px 16px 48px' }}>
        {summary}
        <div style={{ boxShadow: '0 10px 30px rgba(11,42,74,.15)' }}><ScaledSheet>{children}</ScaledSheet></div>
        <div className="row mt16 small" style={{ justifyContent: 'center', color: 'var(--muted)', gap: 6 }}>
          <Phone size={14} />{b.phone} · {b.email}
        </div>
      </div>
      <div className="print-area" style={{ position: 'fixed', left: -10000, top: 0 }} aria-hidden><div ref={ref}>{sheet}</div></div>
    </div>
  );
}

export function PublicDocument({ token }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch(`/api/public/documents/${token}`).then(async (r) => (r.ok ? setD(await r.json()) : setErr((await r.json()).error))).catch(() => setErr('Could not load this document.'));
  }, [token]);
  if (err) return <div className="center-load"><div className="alert error">{err}</div></div>;
  if (!d) return <Loading />;
  const { doc } = d;
  const settings = settingsFor(d.settings, doc.branch);
  document.title = `${DOC_LABELS[doc.type]} ${doc.number} · ${settings.business.name}`;
  const sheet = <DocumentSheet doc={doc} client={doc.client} settings={settings} />;
  const due = doc.type === 'invoice' && ['unpaid', 'partial', 'overdue'].includes(doc.state);
  return (
    <PublicFrame settings={settings} number={doc.number} sheet={sheet}
      summary={due && <div className="alert info mb16">Balance due: <b>{money(doc.balance)}</b>{settings.bank.upi_id ? ` · scan the QR code on the invoice or pay to UPI ${settings.bank.upi_id}` : ''}</div>}>
      {sheet}
    </PublicFrame>
  );
}

export function PublicReceipt({ token }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch(`/api/public/receipts/${token}`).then(async (r) => (r.ok ? setD(await r.json()) : setErr((await r.json()).error))).catch(() => setErr('Could not load this receipt.'));
  }, [token]);
  if (err) return <div className="center-load"><div className="alert error">{err}</div></div>;
  if (!d) return <Loading />;
  const rs = settingsFor(d.settings, d.payment.branch);
  const sheet = <ReceiptSheet payment={d.payment} settings={rs} />;
  return <PublicFrame settings={rs} number={d.payment.number} sheet={sheet}>{sheet}</PublicFrame>;
}
