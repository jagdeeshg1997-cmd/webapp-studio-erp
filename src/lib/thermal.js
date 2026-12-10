// Compact receipt for 58 mm / 80 mm thermal printers, printed through the browser's print window.
// It is an extra option: PDF, WhatsApp and email are unchanged.
import QRCode from 'qrcode';
import { computeTotals, DOC_LABELS } from '../../shared/calc.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const amt = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dt = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const MODES = { upi: 'UPI', bank: 'Bank transfer', cash: 'Cash', cheque: 'Cheque', card: 'Card' };

function shell(width, body) {
  const paper = width === '58' ? 58 : 80;
  const content = paper === 58 ? 48 : 72; // printable width on common printers
  const size = paper === 58 ? 11 : 12;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt</title><style>
@page { size: ${paper}mm auto; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #000; }
body { width: ${content}mm; margin: 0 auto; padding: 3mm 0 6mm; font: ${size}px/1.35 "Courier New", ui-monospace, monospace; }
.c { text-align: center; } .r { text-align: right; } .b { font-weight: 700; }
.big { font-size: ${size + 4}px; font-weight: 700; } .sm { font-size: ${size - 1}px; }
hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
table { width: 100%; border-collapse: collapse; } td { padding: 1px 0; vertical-align: top; }
td.r { white-space: nowrap; padding-left: 4px; }
.tot td { font-weight: 700; font-size: ${size + 2}px; }
img.qr { width: ${paper === 58 ? 30 : 36}mm; height: auto; display: block; margin: 4px auto 0; }
</style></head><body>${body}</body></html>`;
}

function header(settings) {
  const b = settings.business;
  const lines = [
    `<div class="c big">${esc(b.name)}</div>`,
    b.branch ? `<div class="c b">${esc(b.branch)}</div>` : '',
    `<div class="c sm">${esc([b.address, [b.city, b.pincode].filter(Boolean).join(' - ')].filter(Boolean).join(', '))}</div>`,
    b.phone ? `<div class="c sm">Ph: ${esc(b.phone)}${b.whatsapp && b.whatsapp !== b.phone ? ` · WA: ${esc(b.whatsapp)}` : ''}</div>` : '',
    settings.gst.registered && settings.gst.gstin ? `<div class="c sm">GSTIN: ${esc(settings.gst.gstin)}</div>` : '',
  ];
  return lines.filter(Boolean).join('');
}

async function upiQr(settings, amount, note) {
  const upi = settings.bank?.upi_id;
  if (!upi || !(amount > 0)) return '';
  const url = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(settings.business.name)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
  const src = await QRCode.toDataURL(url, { margin: 0, width: 240 });
  return `<img class="qr" src="${src}" alt="UPI QR"><div class="c sm">Scan to pay ₹${amt(amount)} · ${esc(upi)}</div>`;
}

export async function thermalDocHtml(doc, client, settings) {
  const th = settings.thermal || {};
  const t = computeTotals(doc);
  const isInv = doc.type === 'invoice';
  const title = isInv && doc.apply_gst && settings.gst.registered ? 'TAX INVOICE' : DOC_LABELS[doc.type].toUpperCase();
  const paid = Number(doc.paid) || 0;
  const balance = Math.max(0, t.total - paid);
  const items = t.items.map((it) => `<tr><td colspan="2">${esc(it.name)}</td></tr>
    <tr><td class="sm">&nbsp;${esc(it.qty)} x ${amt(it.rate)}</td><td class="r">${amt(it.amount)}</td></tr>`).join('');
  const rows = [
    ['Subtotal', t.subtotal],
    t.discount > 0 ? ['Discount', -t.discount] : null,
    ...t.breakdown.map((x) => [x.label, x.amount]),
    t.round_off ? ['Round off', t.round_off] : null,
  ].filter(Boolean).map(([l, v]) => `<tr><td>${esc(l)}</td><td class="r">${amt(v)}</td></tr>`).join('');
  const body = `${header(settings)}<hr>
    <div class="c b">${esc(title)}</div>
    <table><tr><td>No: ${esc(doc.number)}</td><td class="r">${dt(doc.date)}</td></tr></table>
    ${client ? `<div>To: ${esc(client.name)}${client.phone ? `<br><span class="sm">${esc(client.phone)}</span>` : ''}</div>` : ''}
    <hr><table>${items}</table><hr>
    <table>${rows}<tr class="tot"><td>TOTAL</td><td class="r">₹${amt(t.total)}</td></tr>
    ${isInv && paid > 0 ? `<tr><td>Paid</td><td class="r">${amt(paid)}</td></tr><tr class="b"><td>Balance</td><td class="r">${amt(balance)}</td></tr>` : ''}</table>
    ${isInv && doc.due_date && balance > 0 ? `<div class="sm">Due by ${dt(doc.due_date)}</div>` : ''}
    ${isInv && th.show_qr !== false ? await upiQr(settings, balance, doc.number) : ''}
    <hr><div class="c sm">${esc(th.footer || 'Thank you!')}</div>`;
  return shell(th.width || '80', body);
}

export function thermalReceiptHtml(payment, settings) {
  const th = settings.thermal || {};
  const body = `${header(settings)}<hr>
    <div class="c b">PAYMENT RECEIPT</div>
    <table><tr><td>No: ${esc(payment.number)}</td><td class="r">${dt(payment.date)}</td></tr></table>
    <div>Received from: ${esc(payment.client?.name || payment.client_name || payment.party || '')}</div>
    ${payment.document_number ? `<div class="sm">Against invoice ${esc(payment.document_number)}</div>` : ''}
    <hr><table><tr class="tot"><td>AMOUNT</td><td class="r">₹${amt(payment.amount)}</td></tr>
    <tr><td>Mode</td><td class="r">${esc(MODES[payment.mode] || payment.mode || '')}</td></tr>
    ${payment.reference ? `<tr><td>Ref</td><td class="r">${esc(payment.reference)}</td></tr>` : ''}</table>
    <hr><div class="c sm">${esc(th.footer || 'Thank you!')}</div>`;
  return shell(th.width || '80', body);
}

/** Prints the HTML in a hidden frame so the page itself is untouched. */
export function printHtml(html) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const done = () => setTimeout(() => frame.remove(), 1000);
  frame.onload = () => {
    const w = frame.contentWindow;
    w.addEventListener('afterprint', done);
    setTimeout(() => { w.focus(); w.print(); }, 150);
    setTimeout(done, 60000);
  };
  frame.srcdoc = html;
}
