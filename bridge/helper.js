// Webapp Studio WhatsApp helper.
// Keeps your WhatsApp linked (like WhatsApp Web) and sends the PDFs queued in the ERP.
// It only makes outgoing requests to the ERP, so it works from any laptop with internet.
const fs = require('fs');
const path = require('path');
const pino = require('pino');

const CONFIG_FILE = path.join(__dirname, 'config.json');
if (!fs.existsSync(CONFIG_FILE)) {
  console.error('\nconfig.json is missing. Copy config.example.json to config.json and fill in erp_url and token.\n');
  process.exit(1);
}
const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
const ERP = String(cfg.erp_url || '').replace(/\/+$/, '');
const DRY = process.env.WA_DRY_RUN === '1';
const AUTH_DIR = path.join(__dirname, 'auth_info');
const POLL_MS = 4000;

let sock = null, state = 'connecting', qr = null, linkedAs = null, starting = false, retry = 0, gen = 0, timer = null, busy = false;

const log = (...a) => console.log(new Date().toLocaleTimeString('en-IN'), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wipeAuth = () => { try { fs.rmSync(AUTH_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ } };

async function startWhatsApp() {
  if (DRY) { state = 'connected'; linkedAs = 'dry-run'; log('[WA] DRY RUN: PDFs are logged, not sent'); return; }
  if (starting) return;
  starting = true; clearTimeout(timer);
  const myGen = ++gen;
  try {
    const B = await import('baileys');
    const makeWASocket = B.makeWASocket || B.default;
    const { useMultiFileAuthState, DisconnectReason } = B;
    const { state: auth, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version;
    for (const f of [B.fetchLatestWaWebVersion, B.fetchLatestBaileysVersion]) {
      try { const r = f && await f({}); if (r?.version) { version = r.version; break; } } catch (_) { /* try next */ }
    }
    state = 'connecting';
    const s = sock = makeWASocket({ auth, version, logger: pino({ level: 'silent' }), markOnlineOnConnect: false,
      browser: B.Browsers ? B.Browsers.windows('Chrome') : undefined });
    s.ev.on('creds.update', saveCreds);
    s.ev.on('connection.update', ({ connection, lastDisconnect, qr: q }) => {
      if (myGen !== gen) return;
      if (q) { qr = q; state = 'needs_qr'; log('[WA] Scan the QR code shown in the ERP (Settings → WhatsApp & Email).'); }
      if (connection === 'open') { state = 'connected'; qr = null; retry = 0; linkedAs = (s.user?.id || '').split(':')[0].split('@')[0]; log('[WA] Connected as', linkedAs); }
      if (connection === 'close') {
        qr = null; linkedAs = null;
        const code = lastDisconnect?.error?.output?.statusCode;
        if (code === DisconnectReason.loggedOut) {
          log('[WA] Unlinked from the phone. Preparing a new QR.');
          state = 'logged_out'; wipeAuth(); timer = setTimeout(startWhatsApp, 1000); return;
        }
        if ((code === 405 || code === 401 || code === 403) && retry >= 2) { log('[WA] Session refused. Clearing it for a fresh QR.'); wipeAuth(); }
        state = 'connecting';
        const wait = Math.min(30000, 2000 * 2 ** retry++);
        log(`[WA] Disconnected (${code}). Reconnecting in ${wait / 1000}s`);
        timer = setTimeout(startWhatsApp, wait);
      }
    });
  } catch (e) {
    log('[WA] Could not start:', e.message);
    timer = setTimeout(startWhatsApp, 10000);
  } finally { starting = false; }
}

async function relink() {
  log('[WA] Re-link requested from the ERP.');
  try { await sock?.logout(); } catch (_) { /* ignore */ }
  gen++; try { sock?.end(undefined); } catch (_) { /* ignore */ }
  sock = null; qr = null; linkedAs = null; wipeAuth(); retry = 0;
  await startWhatsApp();
}

async function api(p, body) {
  const res = await fetch(ERP + p, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.token}` }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `ERP replied ${res.status}`);
  return data;
}

async function sendJob(job) {
  if (DRY) { log(`[WA dry] PDF -> +${job.to_addr}: ${job.filename} (${Math.round(job.pdf.length * 0.75 / 1024)} KB)`); return; }
  if (state !== 'connected' || !sock) throw new Error('WhatsApp not connected');
  const jid = `${job.to_addr}@s.whatsapp.net`;
  const [exists] = await sock.onWhatsApp(jid).catch(() => [{ exists: true }]);
  if (exists && exists.exists === false) throw new Error('This number is not on WhatsApp');
  await sock.sendMessage(jid, { document: Buffer.from(job.pdf, 'base64'), mimetype: 'application/pdf', fileName: job.filename, caption: job.message || undefined });
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const r = await api('/api/wa/bridge/poll', { state, qr, linked_as: linkedAs });
    if (r.command === 'relink') await relink();
    for (const job of r.jobs || []) {
      try {
        await sendJob(job);
        await api('/api/wa/bridge/result', { id: job.id, ok: true });
        log(`[WA] Sent ${job.filename} to +${job.to_addr}`);
      } catch (e) {
        await api('/api/wa/bridge/result', { id: job.id, ok: false, error: e.message }).catch(() => {});
        log(`[WA] Could not send ${job.filename}: ${e.message}`);
      }
      await sleep(2500 + Math.random() * 2500); // natural gap between messages
    }
  } catch (e) {
    log('[ERP]', e.message);
  } finally { busy = false; }
}

console.log('\n  Webapp Studio WhatsApp helper');
console.log(`  ERP: ${ERP}`);
console.log('  Keep this window open (you can minimise it).\n');
startWhatsApp();
setInterval(tick, POLL_MS);
tick();
