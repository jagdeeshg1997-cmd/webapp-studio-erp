import { Fragment, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { computeTotals, amountInWords } from '../../shared/calc.js';
import { num, longDate } from '../lib/format.js';

// A4 document that mirrors the Webapp Studio quotation design (794 × 1123 px).
const NAVY = '#0B2A4A';
const BLUE = '#2F80ED';
const BLUE_D = '#1A64C8';
const MUTED = '#5B636B';
const LINE = '#E6E8EB';
const SOFT = '#F5F7FA';

const css = `
.ws-sheet{width:794px;min-height:1123px;box-sizing:border-box;padding:48px 52px 40px;display:flex;flex-direction:column;gap:18px;font-family:'Poppins',system-ui,sans-serif;color:#1F2328;background:#fff;position:relative;overflow:hidden;line-height:1.4}
.ws-sheet *{box-sizing:border-box}
.ws-sheet .t{border-collapse:separate;border-spacing:0;width:100%}
.ws-sheet .t th,.ws-sheet .t td{padding:9px 12px;font-size:13px;text-align:left;vertical-align:middle}
.ws-sheet .t thead th{border-bottom:2px solid ${BLUE};color:${NAVY};font-weight:600;background:${SOFT}}
.ws-sheet .t tbody td,.ws-sheet .t tbody th{border-bottom:1px solid ${LINE}}
.ws-sheet .t tbody tr:last-child td,.ws-sheet .t tbody tr:last-child th{border-bottom:2px solid ${NAVY}}
.ws-sheet .r{text-align:right!important}
.ws-sheet .eb{font-size:11px;font-weight:600;letter-spacing:1px;color:${BLUE_D}}
.ws-sheet .m{font-size:12px;color:${MUTED}}
.ws-sheet tr{page-break-inside:avoid}
`;

const TITLES = { quotation: 'QUOTATION', sale_order: 'SALE ORDER', invoice: 'INVOICE' };

function ItemTable({ title, items, showSavings, showQty, startNo, note }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{title}</div>
        {note && <div style={{ fontSize: 11, color: MUTED }}>{note}</div>}
      </div>
      <table className="t">
        <thead>
          <tr>
            <th style={{ width: '7%' }}>No.</th>
            <th>Service</th>
            {showQty && <th className="r" style={{ width: '9%' }}>Qty</th>}
            {showSavings && <th className="r" style={{ width: '16%' }}>Market price</th>}
            <th className="r" style={{ width: '15%' }}>{showSavings ? 'Our price' : 'Rate'}</th>
            {showSavings ? <th className="r" style={{ width: '13%' }}>You save</th> : <th className="r" style={{ width: '16%' }}>Amount</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => {
            const save = it.market_price > it.rate ? Math.round(((it.market_price - it.rate) / it.market_price) * 100) : 0;
            return (
              <tr key={i}>
                <td>{startNo + i}</td>
                <th scope="row" style={{ fontWeight: 400 }}>
                  {it.name}
                  {(it.description || (it.sac && !showSavings)) && (
                    <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>
                      {it.description}{it.description && it.sac && !showSavings ? ' · ' : ''}{it.sac && !showSavings ? `SAC ${it.sac}` : ''}
                    </div>
                  )}
                </th>
                {showQty && <td className="r">{it.qty}</td>}
                {showSavings && <td className="r" style={{ color: MUTED, textDecoration: it.market_price ? 'line-through' : 'none' }}>{it.market_price ? num(it.market_price * (showQty ? 1 : it.qty)) : '—'}</td>}
                <td className="r" style={{ fontWeight: 600, color: NAVY }}>{num(showQty ? it.rate : it.amount)}</td>
                {showSavings
                  ? <td className="r" style={{ fontWeight: 600, color: BLUE_D }}>{save ? `${save}%` : '—'}</td>
                  : <td className="r" style={{ fontWeight: 600, color: NAVY }}>{num(it.amount)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function UpiQr({ upi, name, amount, note }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!upi) return;
    const url = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(name)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
    QRCode.toDataURL(url, { margin: 0, width: 180, color: { dark: NAVY, light: '#ffffff' } }).then(setSrc).catch(() => setSrc(''));
  }, [upi, name, amount, note]);
  if (!upi || !src) return null;
  return <img src={src} alt="UPI QR code" style={{ width: 78, height: 78, display: 'block' }} />;
}

export default function DocumentSheet({ doc, client, settings }) {
  const s = settings;
  const b = s.business;
  const t = computeTotals(doc);
  const showSavings = doc.extra?.show_savings ?? doc.type === 'quotation';
  const oneTime = t.items.filter((it) => it.kind !== 'monthly');
  const monthly = t.items.filter((it) => it.kind === 'monthly');
  const showQty = t.items.some((it) => Number(it.qty) !== 1);
  const gstOn = !!doc.apply_gst;
  const isInvoice = doc.type === 'invoice';
  const title = isInvoice && gstOn && s.gst.registered ? 'TAX INVOICE' : TITLES[doc.type];
  const oneTimeTotal = oneTime.reduce((a, it) => a + it.amount, 0);
  const monthlyTotal = monthly.reduce((a, it) => a + it.amount / (it.qty || 1), 0);
  const oneTimeMarket = oneTime.reduce((a, it) => a + (it.market_price || 0) * it.qty, 0);
  const monthlyMarket = monthly.reduce((a, it) => a + (it.market_price || 0), 0);
  const paid = Number(doc.paid) || 0;
  const terms = String(doc.terms || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const cl = client || {};
  const addr = [cl.city, cl.state].filter(Boolean).join(', ');
  const priceNote = gstOn ? 'Amounts in ₹' : 'Amounts in ₹, excluding GST';
  const bank = s.bank || {};
  const hasBank = bank.account_no || bank.upi_id;

  return (
    <div className="ws-sheet">
      <style>{css}</style>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: NAVY }} />
      <div style={{ position: 'absolute', top: 8, left: 0, width: 160, height: 4, background: BLUE }} />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
        <img src="/logo.png" alt={b.name} style={{ width: 240, height: 51, display: 'block' }} />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600, letterSpacing: 3, color: NAVY }}>{title}</h1>
          <div className="m">No. {doc.number || 'DRAFT'}</div>
          {b.branch && <div className="m">{b.branch}</div>}
          {s.gst.registered && s.gst.gstin && <div className="m">GSTIN: {s.gst.gstin}</div>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16, background: SOFT, border: `1px solid ${LINE}`, borderRadius: 10, padding: '14px 18px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div className="eb">{doc.type === 'quotation' ? 'PREPARED FOR' : 'BILL TO'}</div>
          <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{cl.name || 'Select a client'}</div>
          <div className="m">{[doc.attn ? `Attn: ${doc.attn}` : cl.contact_person ? `Attn: ${cl.contact_person}` : '', addr].filter(Boolean).join(' · ')}</div>
          {cl.address && <div className="m">{cl.address}{cl.pincode ? ` – ${cl.pincode}` : ''}</div>}
          {cl.gstin && <div className="m">GSTIN: {cl.gstin}</div>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end', textAlign: 'right' }}>
          <div className="eb">DETAILS</div>
          <div className="m">Date: {longDate(doc.date)}</div>
          {doc.due_date && <div className="m">{doc.type === 'quotation' ? 'Valid until' : doc.type === 'invoice' ? 'Due date' : 'Delivery by'}: {longDate(doc.due_date)}</div>}
          {doc.source?.number && <div className="m">Ref: {doc.source.number}</div>}
          {gstOn && <div className="m">Place of supply: {cl.state || b.state}</div>}
          {doc.title && <div className="m" style={{ color: NAVY, fontWeight: 500 }}>{doc.title}</div>}
        </div>
      </div>

      {oneTime.length > 0 && <ItemTable title="One-time services" items={oneTime} showSavings={showSavings} showQty={showQty} startNo={1} note={priceNote} />}
      {monthly.length > 0 && <ItemTable title="Monthly services" items={monthly} showSavings={showSavings} showQty={showQty} startNo={oneTime.length + 1} note={oneTime.length ? null : priceNote} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16, pageBreakInside: 'avoid' }}>
        <div style={{ background: NAVY, color: '#fff', borderRadius: 12, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 8, position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: 5, background: BLUE }} />
          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1.2, color: '#8DBBF7' }}>{doc.type === 'quotation' && doc.package_note ? 'RECOMMENDED PACKAGE' : 'SUMMARY'}</div>
          {doc.type === 'quotation' && doc.package_note && <div style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-line' }}>{doc.package_note}</div>}
          {doc.type === 'quotation' && doc.package_note ? null : doc.type === 'quotation' && oneTime.length > 0 && monthly.length > 0 ? (
            <>
              <div style={{ fontSize: 13, lineHeight: 1.45 }}>One-time services</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <div style={{ fontSize: 24, fontWeight: 600 }}>₹{num(oneTimeTotal)}</div>
                {oneTimeMarket > oneTimeTotal && <div style={{ fontSize: 13, color: '#9FB7D3', textDecoration: 'line-through' }}>₹{num(oneTimeMarket)}</div>}
              </div>
              <div style={{ height: 1, background: 'rgba(255,255,255,0.18)' }} />
              <div style={{ fontSize: 13, lineHeight: 1.45 }}>Monthly care</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <div style={{ fontSize: 20, fontWeight: 600 }}>₹{num(monthlyTotal)}<span style={{ fontSize: 12, fontWeight: 400 }}> /month</span></div>
                {monthlyMarket > monthlyTotal && <div style={{ fontSize: 13, color: '#9FB7D3', textDecoration: 'line-through' }}>₹{num(monthlyMarket)}</div>}
              </div>
            </>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 12px', fontSize: 13 }}>
              <span style={{ color: '#C9D6E6' }}>Subtotal</span><span style={{ textAlign: 'right' }}>₹{num(t.subtotal)}</span>
              {t.discount > 0 && <><span style={{ color: '#C9D6E6' }}>Discount</span><span style={{ textAlign: 'right' }}>− ₹{num(t.discount)}</span></>}
              {t.breakdown.map((x) => <Fragment key={x.label}><span style={{ color: '#C9D6E6' }}>{x.label}</span><span style={{ textAlign: 'right' }}>₹{num(x.amount)}</span></Fragment>)}
              {t.round_off !== 0 && <><span style={{ color: '#C9D6E6' }}>Round off</span><span style={{ textAlign: 'right' }}>{t.round_off > 0 ? '+' : '−'} ₹{num(Math.abs(t.round_off))}</span></>}
            </div>
          )}
          {!doc.extra?.hide_total && <div style={{ height: 1, background: 'rgba(255,255,255,0.18)' }} />}
          {!doc.extra?.hide_total && <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ fontSize: 12, color: '#8DBBF7', fontWeight: 600, letterSpacing: 1 }}>TOTAL</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              {showSavings && t.market_total > t.subtotal && <div style={{ fontSize: 13, color: '#9FB7D3', textDecoration: 'line-through' }}>₹{num(t.market_total)}</div>}
              <div style={{ fontSize: 26, fontWeight: 600 }}>₹{num(t.total)}</div>
            </div>
          </div>}
          {isInvoice && paid > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 12px', fontSize: 13 }}>
              <span style={{ color: '#C9D6E6' }}>Received</span><span style={{ textAlign: 'right' }}>₹{num(paid)}</span>
              <span style={{ fontWeight: 600 }}>Balance due</span><span style={{ textAlign: 'right', fontWeight: 600 }}>₹{num(Math.max(0, t.total - paid))}</span>
            </div>
          )}
          {doc.type !== 'quotation' && <div style={{ fontSize: 11, color: '#9FB7D3' }}>{amountInWords(t.total)}</div>}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
            <div className="eb" style={{ letterSpacing: 1.2 }}>TERMS</div>
            <div style={{ fontSize: 12, lineHeight: 1.5 }}>
              {terms.map((x, i) => <div key={i}>• {x}</div>)}
              {!gstOn && !s.gst.registered && doc.type !== 'quotation' && s.gst.show_note_when_unregistered && <div style={{ color: MUTED }}>• GST not applicable (supplier not registered under GST).</div>}
            </div>
            {doc.notes && <div style={{ fontSize: 12, color: MUTED, marginTop: 4, whiteSpace: 'pre-wrap' }}>{doc.notes}</div>}
          </div>
          {doc.type !== 'quotation' && hasBank && (
            <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: '14px 18px', display: 'flex', gap: 14, alignItems: 'center' }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12 }}>
                <div className="eb" style={{ letterSpacing: 1.2, marginBottom: 2 }}>PAYMENT DETAILS</div>
                {bank.account_no && <>
                  <div><span style={{ color: MUTED }}>A/c name:</span> {bank.account_name}</div>
                  <div><span style={{ color: MUTED }}>A/c no:</span> {bank.account_no}</div>
                  <div><span style={{ color: MUTED }}>IFSC:</span> {bank.ifsc}{bank.bank_name ? ` · ${bank.bank_name}` : ''}</div>
                </>}
                {bank.upi_id && <div><span style={{ color: MUTED }}>UPI:</span> {bank.upi_id}</div>}
              </div>
              {isInvoice && <UpiQr upi={bank.upi_id} name={b.name} amount={Math.max(0, t.total - paid)} note={doc.number || ''} />}
            </div>
          )}
        </div>
      </div>

      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `2px solid ${BLUE}`, paddingTop: 12, pageBreakInside: 'avoid' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src="/icon.png" alt="" style={{ width: 28, height: 28, display: 'block' }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: NAVY }}>{b.branch ? `${b.name} · ${b.branch}` : `${b.owner} · ${b.name}`}</div>
            <div className="m">{[b.phone, b.whatsapp && b.whatsapp !== b.phone ? `WhatsApp ${b.whatsapp}` : '', b.email, b.website].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.5, color: MUTED, textAlign: 'right' }}>
          {b.address}<br />{b.city}{b.pincode ? ` – ${b.pincode}` : ''}, {b.state}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Payment receipt (Payment In) ---------------- */
export function ReceiptSheet({ payment, settings }) {
  const b = settings.business;
  const cl = payment.client || {};
  const MODES = { upi: 'UPI', bank: 'Bank transfer', cash: 'Cash', cheque: 'Cheque', card: 'Card' };
  return (
    <div className="ws-sheet" style={{ minHeight: 1123 }}>
      <style>{css}</style>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: NAVY }} />
      <div style={{ position: 'absolute', top: 8, left: 0, width: 160, height: 4, background: BLUE }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
        <img src="/logo.png" alt={b.name} style={{ width: 240, height: 51, display: 'block' }} />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600, letterSpacing: 3, color: NAVY }}>RECEIPT</h1>
          <div className="m">No. {payment.number}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16, background: SOFT, border: `1px solid ${LINE}`, borderRadius: 10, padding: '14px 18px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div className="eb">RECEIVED FROM</div>
          <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{cl.name || payment.party}</div>
          <div className="m">{[cl.contact_person, cl.city].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end', textAlign: 'right' }}>
          <div className="eb">DETAILS</div>
          <div className="m">Date: {longDate(payment.date)}</div>
          <div className="m">Mode: {MODES[payment.mode] || payment.mode}</div>
          {payment.reference && <div className="m">Ref: {payment.reference}</div>}
        </div>
      </div>
      <div style={{ background: NAVY, color: '#fff', borderRadius: 12, padding: '22px 24px', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: 5, background: BLUE }} />
        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1.2, color: '#8DBBF7' }}>AMOUNT RECEIVED</div>
        <div style={{ fontSize: 36, fontWeight: 600, marginTop: 6 }}>₹{num(payment.amount)}</div>
        <div style={{ fontSize: 13, color: '#9FB7D3' }}>{amountInWords(payment.amount)}</div>
        {payment.document_number && <div style={{ fontSize: 13, marginTop: 10 }}>Against invoice {payment.document_number}</div>}
      </div>
      {payment.notes && <div style={{ fontSize: 13, color: MUTED }}>{payment.notes}</div>}
      <div style={{ fontSize: 13, color: MUTED }}>Thank you for your payment. This is a computer generated receipt.</div>
      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `2px solid ${BLUE}`, paddingTop: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src="/icon.png" alt="" style={{ width: 28, height: 28, display: 'block' }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: NAVY }}>{b.branch ? `${b.name} · ${b.branch}` : `${b.owner} · ${b.name}`}</div>
            <div className="m">{[b.phone, b.whatsapp && b.whatsapp !== b.phone ? `WhatsApp ${b.whatsapp}` : '', b.email, b.website].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.5, color: MUTED, textAlign: 'right' }}>
          {b.address}<br />{b.city}{b.pincode ? ` – ${b.pincode}` : ''}, {b.state}
        </div>
      </div>
    </div>
  );
}
