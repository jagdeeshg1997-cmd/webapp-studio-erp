import { num, longDate } from './format.js';
import { DOC_LABELS } from '../../shared/calc.js';

/** Fills {placeholders}. A line whose placeholders are all empty is dropped, so optional details disappear cleanly. */
export function renderTemplate(tpl, vars) {
  return String(tpl || '').split('\n').filter((line) => {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    return !keys.length || keys.some((k) => vars[k] !== undefined && vars[k] !== null && vars[k] !== '');
  }).map((line) => line.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function paymentDetails(bank = {}) {
  const lines = [];
  if (bank.upi_id) lines.push(`Pay by UPI: ${bank.upi_id}`);
  if (bank.account_no) lines.push(`Bank transfer: ${bank.account_name ? bank.account_name + ', ' : ''}A/c ${bank.account_no}${bank.ifsc ? `, IFSC ${bank.ifsc}` : ''}${bank.bank_name ? ` (${bank.bank_name})` : ''}`);
  return lines.join('\n');
}

/** Variables for a quotation / sale order / invoice, or a receipt (payment). */
export function messageVars({ doc, payment, client, settings }) {
  const b = settings.business;
  const base = {
    client: doc?.attn || client?.contact_person || client?.name || payment?.client_name || '',
    business: b.branch ? `${b.name} (${b.branch})` : b.name, owner: b.owner, phone: b.whatsapp || b.phone, website: b.website, email: b.email,
  };
  if (payment) {
    return { ...base, doc: 'Receipt', number: payment.number, total: num(payment.amount), date: longDate(payment.date),
      against_part: payment.document_number ? ` against invoice ${payment.document_number}` : '' };
  }
  const isInv = doc.type === 'invoice';
  const balance = isInv ? Math.max(0, doc.total - (doc.paid || 0)) : 0;
  return {
    ...base,
    doc: DOC_LABELS[doc.type], number: doc.number, total: num(doc.total), date: longDate(doc.date),
    balance: isInv && doc.paid > 0 && balance > 0 ? num(balance) : '',
    due_date: isInv ? longDate(doc.due_date) : '',
    valid_until: doc.type === 'quotation' ? longDate(doc.due_date) : '',
    delivery: doc.type === 'sale_order' ? longDate(doc.due_date) : '',
    title_part: doc.title ? ` for ${doc.title}` : '',
    payment_details: isInv && balance > 0 ? paymentDetails(settings.bank) : '',
  };
}

export const waTemplateKey = (type) => ({ quotation: 'wa_quotation', sale_order: 'wa_sale_order', invoice: 'wa_invoice', receipt: 'wa_receipt' }[type]);
