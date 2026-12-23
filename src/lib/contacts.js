// Phone contacts → lead rows. Android Chrome has a built-in contact picker; elsewhere (iPhone, desktop)
// a contacts file (.vcf, exported from the phone's Contacts app) is read instead.
export const canPickContacts = () => typeof navigator !== 'undefined' && 'contacts' in navigator && typeof window.ContactsManager !== 'undefined';

export async function pickContacts() {
  const list = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true });
  return list.map((c) => ({ Name: (c.name || [])[0] || '', Phone: (c.tel || [])[0] || '', Email: (c.email || [])[0] || '' }))
    .filter((r) => r.Phone || r.Email);
}

const unescape = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
function decodeQP(v) {
  try {
    const bytes = v.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return decodeURIComponent(escape(bytes));
  } catch { return v; }
}

export function parseVcf(text) {
  const lines = String(text).replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').replace(/=\n/g, '=\n').split('\n');
  const rows = [];
  let cur = null;
  for (const line of lines) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const head = line.slice(0, i).toUpperCase();
    let val = line.slice(i + 1);
    if (head.includes('QUOTED-PRINTABLE')) val = decodeQP(val);
    val = unescape(val);
    const key = head.split(';')[0].replace(/^ITEM\d+\./, '');
    if (key === 'BEGIN') cur = {};
    else if (key === 'END' && cur) {
      if (!cur.Name && cur._n) cur.Name = cur._n;
      delete cur._n;
      if (cur.Phone || cur.Email) rows.push({ Name: cur.Name || '', Company: cur.Company || '', Phone: cur.Phone || '', Email: cur.Email || '' });
      cur = null;
    } else if (cur) {
      if (key === 'FN') cur.Name = val;
      else if (key === 'N') cur._n = val.split(';').slice(0, 2).reverse().filter(Boolean).join(' ');
      else if (key === 'TEL' && !cur.Phone) cur.Phone = val;
      else if (key === 'EMAIL' && !cur.Email) cur.Email = val;
      else if (key === 'ORG' && !cur.Company) cur.Company = val.split(';')[0];
    }
  }
  return rows;
}
