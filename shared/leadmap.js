// Shared by the API and the browser: turns a spreadsheet / form row with loosely named columns into a lead.

const FIELDS = {
  name: ['name', 'contactname', 'contact', 'fullname', 'person', 'contactperson', 'ownername', 'customername', 'clientname', 'firstname'],
  company: ['company', 'companyname', 'business', 'businessname', 'organisation', 'organization', 'firm', 'shop', 'shopname', 'brand', 'title'],
  phone: ['phone', 'mobile', 'phonenumber', 'mobilenumber', 'mobileno', 'phoneno', 'contactnumber', 'contactno', 'whatsapp', 'whatsappnumber', 'number', 'tel', 'telephone', 'cell'],
  email: ['email', 'emailid', 'emailaddress', 'mail', 'mailid'],
  city: ['city', 'location', 'town', 'area', 'place', 'district', 'locality'],
  service_interest: ['service', 'services', 'serviceneeded', 'servicesneeded', 'interest', 'interestedin', 'requirement', 'requirements', 'need', 'needs', 'product', 'apptype', 'type'],
  source: ['source', 'leadsource', 'heardvia', 'howdidyouhearaboutus', 'howdidyouhear', 'referredby'],
  value: ['value', 'dealvalue', 'expectedvalue', 'amount', 'estimatedvalue'],
  priority: ['priority', 'temperature', 'leadtemperature', 'rating', 'leadrating', 'heat'],
  notes: ['notes', 'note', 'remarks', 'remark', 'comments', 'comment', 'description', 'details', 'message', 'projectdescription', 'pain', 'challenge'],
};
const SKIP = ['honey', 'honeypot', 'next', 'template', 'captcha', 'subject', 'websiteurl2', 'formkey', 'apikey', 'key', 'timestamp', 'id', 'sno', 'slno', 'srno', 'serialno', 's'];

const norm = (k) => String(k || '').toLowerCase().replace(/^_+/, '').replace(/[^a-z0-9]/g, '');
const LOOKUP = {};
for (const [f, keys] of Object.entries(FIELDS)) for (const k of keys) LOOKUP[k] = f;

export const LEAD_TEMPLATE_COLUMNS = ['Name', 'Company', 'Phone', 'Email', 'City', 'Requirement', 'Source', 'Priority', 'Value', 'Notes'];

export const phoneKey = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
};

const clip = (v, n = 300) => String(v ?? '').trim().slice(0, n);

/** Map one row (object of column -> value) to lead fields. Returns null when it has no phone and no email. */
export function rowToLead(row) {
  const out = {};
  const extras = [];
  for (const [rawKey, rawVal] of Object.entries(row || {})) {
    const val = Array.isArray(rawVal) ? rawVal.join(', ') : rawVal;
    if (val === undefined || val === null || String(val).trim() === '') continue;
    const k = norm(rawKey);
    if (!k || SKIP.includes(k)) continue;
    const f = LOOKUP[k];
    if (f && out[f] === undefined) out[f] = clip(val, f === 'notes' ? 2000 : 300);
    else extras.push(`${clip(rawKey, 60).replace(/^_+/, '')}: ${clip(val, 500)}`);
  }
  if (!out.name && out.company) out.name = out.company;
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) { extras.push(`Email (as given): ${out.email}`); delete out.email; }
  if (!out.phone && !out.email) return null;
  if (!out.name) out.name = out.email ? out.email.split('@')[0] : out.phone;
  if (out.value !== undefined) {
    const n = Number(String(out.value).replace(/[₹,\s]/g, ''));
    if (Number.isFinite(n) && n >= 0) out.value = n;
    else { extras.push(`Budget: ${out.value}`); delete out.value; }
  }
  if (out.priority !== undefined) {
    const p = String(out.priority).toLowerCase();
    out.priority = /hot|high|^a$|urgent/.test(p) ? 'hot' : /cold|low|^c$/.test(p) ? 'cold' : 'warm';
  }
  if (extras.length) out.notes = [out.notes, extras.join('\n')].filter(Boolean).join('\n\n').slice(0, 4000);
  return out;
}

/** Minimal RFC 4180 CSV / TSV parser. Returns an array of objects keyed by the header row. */
export function parseTable(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return arraysToObjects(rows);
}

export function arraysToObjects(rows) {
  const clean = rows.filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
  if (!clean.length) return [];
  const head = clean[0].map((h, i) => String(h ?? '').trim() || `Column ${i + 1}`);
  return clean.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Google Sheets share/edit link -> CSV export link (sheet must be "Anyone with the link can view"). */
export function sheetCsvUrl(url) {
  const s = String(url || '').trim();
  const m = s.match(/docs\.google\.com\/spreadsheets\/d\/(e\/)?([a-zA-Z0-9_-]+)/);
  if (!m) return null;
  const gid = (s.match(/[#&?]gid=(\d+)/) || [])[1];
  if (m[1]) return `https://docs.google.com/spreadsheets/d/e/${m[2]}/pub?output=csv${gid ? `&gid=${gid}` : ''}`;
  return `https://docs.google.com/spreadsheets/d/${m[2]}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
}
