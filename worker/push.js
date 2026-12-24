// Web push without a third-party library: a VAPID-signed, empty push that wakes the device's service worker,
// which then fetches the text from /api/push/pending.
import { all, first, run } from './db.js';

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const EC = { name: 'ECDSA', namedCurve: 'P-256' };
// Only real browser push services, so a made-up endpoint can't make the server call other addresses.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function validEndpoint(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.port && String(url).length < 1000 && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

export async function pushKeys(db) {
  let st = await first(db, 'SELECT public_key, private_jwk FROM push_state WHERE id = 1');
  if (!st?.public_key) {
    const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    const pub = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
    const jwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
    // Two first requests at once: only one key is kept.
    await run(db, 'UPDATE push_state SET public_key = ?, private_jwk = ? WHERE id = 1 AND public_key IS NULL', pub, jwk);
    st = await first(db, 'SELECT public_key, private_jwk FROM push_state WHERE id = 1');
  }
  return st;
}

export async function vapidHeader(keys, endpoint, now = Date.now()) {
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://erp.webappstudio.in' })}`;
  const key = await crypto.subtle.importKey('jwk', JSON.parse(keys.private_jwk), EC, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head));
  return `vapid t=${head}.${b64url(sig)}, k=${keys.public_key}`;
}

/** Saves the alert and wakes every device of that user. Returns how many devices accepted it. */
export async function notify(db, userId, { title, body, commitmentId = null }) {
  const subs = await all(db, 'SELECT id, endpoint FROM push_subscriptions WHERE user_id = ?', userId);
  if (!subs.length) return 0;
  await run(db, 'INSERT INTO push_alerts (user_id, commitment_id, title, body) VALUES (?, ?, ?, ?)', userId, commitmentId, title, body || null);
  const keys = await pushKeys(db);
  let sent = 0;
  for (const s of subs) {
    try {
      const res = await fetch(s.endpoint, { method: 'POST', headers: { Authorization: await vapidHeader(keys, s.endpoint), TTL: '14400', Urgency: 'high' } });
      if (res.ok) sent++;
      // The browser dropped this subscription (app removed or notifications switched off).
      else if (res.status === 404 || res.status === 410) await run(db, 'DELETE FROM push_subscriptions WHERE id = ?', s.id);
      else console.error('Push refused:', res.status);
    } catch (e) { console.error('Push failed:', e.message); }
  }
  return sent;
}
