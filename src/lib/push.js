// Notifications on this phone or computer. They arrive even when the ERP is closed.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Notifications are not ready yet. Close the ERP, open it again and retry.')), ms))]);

async function currentSub() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** state: 'on' | 'off' | 'blocked' | 'install' (iPhone: add to the home screen first) | 'none' | null while checking */
export function usePush() {
  const [state, setState] = useState(null);
  const check = useCallback(async () => {
    if (!supported()) return setState(isIos() && !window.navigator.standalone ? 'install' : 'none');
    if (Notification.permission === 'denied') return setState('blocked');
    const sub = Notification.permission === 'granted' ? await currentSub().catch(() => null) : null;
    if (!sub) return setState('off');
    // Keeps the link between this device and whoever is signed in now.
    try { await api.post('/push/subscribe', { endpoint: sub.endpoint }); setState('on'); } catch { setState('off'); }
  }, []);
  useEffect(() => { check(); }, [check]);

  const enable = async () => {
    if ((await Notification.requestPermission()) !== 'granted') { await check(); throw new Error('Notifications were not allowed.'); }
    const reg = await timeout(navigator.serviceWorker.ready, 8000);
    const { key } = await api.get('/push/key');
    const old = await reg.pushManager.getSubscription();
    if (old) await old.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    await api.post('/push/subscribe', { endpoint: sub.endpoint });
    setState('on');
    await api.post('/push/test');
  };
  const disable = async () => { await dropPush(); setState('off'); };
  return { state, enable, disable };
}

/** Stops notifications on this device (also used when signing out). */
export async function dropPush() {
  if (!supported()) return;
  const sub = await currentSub().catch(() => null);
  if (!sub) return;
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
