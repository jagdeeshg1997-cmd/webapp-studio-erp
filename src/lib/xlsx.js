// Reads the first worksheet of an .xlsx file in the browser, with no library: an .xlsx is a zip of XML files.
// Returns rows as arrays of cell text. Uses the browser's built-in DecompressionStream for the zip entries.

async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

async function unzip(buf) {
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This is not a valid .xlsx file.');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    files[name] = { method, csize, local };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return async (name) => {
    const f = files[name];
    if (!f) return null;
    const lp = f.local;
    const start = lp + 30 + v.getUint16(lp + 26, true) + v.getUint16(lp + 28, true);
    const data = u8.subarray(start, start + f.csize);
    const raw = f.method === 0 ? data : await inflate(data);
    return dec.decode(raw);
  };
}

const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const colIndex = (ref) => {
  const letters = String(ref).replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};
const textOf = (el) => [...el.getElementsByTagName('t')].map((t) => t.textContent).join('');

export async function readXlsx(file) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open Excel files. Save the sheet as CSV and upload that instead.');
  const get = await unzip(await file.arrayBuffer());
  const wb = await get('xl/workbook.xml');
  if (!wb) throw new Error('This is not a valid .xlsx file.');
  const firstSheet = xml(wb).getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') || firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  let path = 'xl/worksheets/sheet1.xml';
  const rels = await get('xl/_rels/workbook.xml.rels');
  if (rels && rid) {
    const rel = [...xml(rels).getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid);
    const target = rel?.getAttribute('Target');
    if (target) path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const ssXml = await get('xl/sharedStrings.xml');
  const shared = ssXml ? [...xml(ssXml).getElementsByTagName('si')].map(textOf) : [];
  const sheet = await get(path);
  if (!sheet) throw new Error('Could not find the first sheet in this file.');
  const rows = [];
  for (const r of xml(sheet).getElementsByTagName('row')) {
    const row = [];
    let next = 0;
    for (const c of r.getElementsByTagName('c')) {
      const ref = c.getAttribute('r');
      const i = ref ? colIndex(ref) : next;
      next = i + 1;
      const t = c.getAttribute('t');
      const vEl = c.getElementsByTagName('v')[0];
      let val = '';
      if (t === 's') val = shared[Number(vEl?.textContent)] ?? '';
      else if (t === 'inlineStr') val = textOf(c);
      else if (t === 'b') val = vEl?.textContent === '1' ? 'TRUE' : 'FALSE';
      else val = vEl?.textContent ?? '';
      // Phone numbers saved as numbers come back like 9876543210 or 9.87654321E9
      if (!t && /e\+?\d+$/i.test(val)) { const n = Number(val); if (Number.isFinite(n)) val = String(Math.round(n)); }
      row[i] = val;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}
