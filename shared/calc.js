// Shared between the Worker and the browser so totals always match.
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function computeTotals(doc) {
  const items = (doc.items || []).map((it) => {
    const qty = Math.max(0, Number(it.qty) || 0);
    const rate = Math.max(0, Number(it.rate) || 0);
    return { ...it, qty, rate, amount: r2(qty * rate) };
  });
  const subtotal = r2(items.reduce((s, it) => s + it.amount, 0));
  const discount = Math.min(Math.max(0, r2(doc.discount)), subtotal);
  const factor = subtotal > 0 ? (subtotal - discount) / subtotal : 0;
  const taxable = r2(subtotal - discount);
  const taxes = {}; // rate -> tax amount
  if (doc.apply_gst) {
    for (const it of items) {
      const rate = Math.min(28, Math.max(0, Number(it.gst_rate ?? 18) || 0));
      if (!rate) continue;
      taxes[rate] = (taxes[rate] || 0) + it.amount * factor * rate / 100;
    }
  }
  const breakdown = [];
  let tax_total = 0;
  for (const [rate, amt] of Object.entries(taxes).sort((a, b) => a[0] - b[0])) {
    const a = r2(amt);
    tax_total += a;
    if (doc.gst_mode === 'inter') breakdown.push({ label: `IGST @ ${rate}%`, amount: a });
    else {
      const half = r2(a / 2);
      breakdown.push({ label: `CGST @ ${rate / 2}%`, amount: half });
      breakdown.push({ label: `SGST @ ${rate / 2}%`, amount: r2(a - half) });
    }
  }
  tax_total = r2(tax_total);
  const raw = taxable + tax_total;
  const total = Math.round(raw);
  const round_off = r2(total - raw);
  const market_total = r2(items.reduce((s, it) => s + (Number(it.market_price) || 0) * it.qty, 0));
  return { items, subtotal, discount, taxable, tax_total, breakdown, round_off, total, market_total };
}

// Financial year start (April) e.g. 2026-12-10 -> 2026, 2027-02-01 -> 2026
export function fyStartYear(dateStr) {
  const m = /^(\d{4})-(\d{2})/.exec(String(dateStr || ''));
  if (!m) { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; }
  const y = Number(m[1]);
  return Number(m[2]) >= 4 ? y : y - 1;
}

export const DOC_LABELS = {
  quotation: 'Quotation',
  sale_order: 'Sale Order',
  invoice: 'Invoice',
};

// Indian number words for invoices ("Rupees Twenty Thousand Only")
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function two(n) { return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`; }
function three(n) { const h = Math.floor(n / 100), r = n % 100; return [h ? `${ONES[h]} Hundred` : '', r ? two(r) : ''].filter(Boolean).join(' '); }
export function amountInWords(num) {
  let n = Math.round(Number(num) || 0);
  if (n === 0) return 'Rupees Zero Only';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (n) parts.push(three(n));
  return `Rupees ${parts.join(' ')} Only`;
}
