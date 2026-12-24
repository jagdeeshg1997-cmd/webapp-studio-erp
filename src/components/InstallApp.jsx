import { useEffect, useState } from 'react';
import { Download, X, Share, PlusSquare } from 'lucide-react';
import { Button, Modal } from './ui.jsx';

// Android/desktop Chrome fire beforeinstallprompt; iPhone has no prompt, so we show the two Safari steps.
let deferred = null;
const listeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });
}

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
// Opened from a home screen icon that still shows the title and web address bar: an old shortcut, not the installed app.
const isOldShortcut = () => window.matchMedia?.('(display-mode: minimal-ui)').matches;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isPhone = () => window.matchMedia?.('(max-width: 900px)').matches;

export function useInstall() {
  const [, tick] = useState(0);
  const [help, setHelp] = useState(false);
  useEffect(() => { const f = () => tick((n) => n + 1); listeners.add(f); return () => listeners.delete(f); }, []);
  const can = !isStandalone() && (deferred || isIos() || isPhone());
  const install = async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; tick((n) => n + 1); return; }
    setHelp(true);
  };
  const helpModal = help && <InstallHelp onClose={() => setHelp(false)} />;
  return { can, install, helpModal };
}

const HIDE_KEY = 'ws.install.hide.2';

export function InstallBanner() {
  const { can, install, helpModal } = useInstall();
  const [hidden, setHidden] = useState(() => Number(localStorage.getItem(HIDE_KEY) || 0) > Date.now());
  const old = isOldShortcut();
  if (!can || (hidden && !old) || !isPhone()) return helpModal || null;
  const hide = () => { localStorage.setItem(HIDE_KEY, String(Date.now() + 7 * 864e5)); setHidden(true); };
  return (
    <>
      <div className="install-banner">
        <img src="/icon-192.png" alt="" />
        <div className="grow"><b>{old ? 'Remove the web address bar' : 'Install Webapp Studio ERP'}</b><span>{old ? 'Reinstall once to open full screen' : 'Opens full screen like a phone app'}</span></div>
        <Button variant="primary" size="sm" onClick={install}>Install</Button>
        {!old && <button type="button" className="x" onClick={hide} aria-label="Not now"><X size={16} /></button>}
      </div>
      {helpModal}
    </>
  );
}

function InstallHelp({ onClose }) {
  const ios = isIos();
  return (
    <Modal title="Install the app" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Got it</Button>}>
      {ios ? (
        <ol className="install-steps">
          <li>Open <b>erp.webappstudio.in</b> in <b>Safari</b>.</li>
          <li>Tap the <b>Share</b> button <Share size={16} /> at the bottom.</li>
          <li>Scroll and tap <b>Add to Home Screen</b> <PlusSquare size={16} />, then <b>Add</b>.</li>
          <li>Open <b>WS ERP</b> from your home screen. It runs full screen.</li>
        </ol>
      ) : (
        <ol className="install-steps">
          <li>If the ERP is already on your phone, press and hold its icon and tap <b>Uninstall</b>. If you only see <b>Remove</b>, tap that.</li>
          <li>Open <b>erp.webappstudio.in</b> in <b>Chrome</b>.</li>
          <li>Tap the <b>⋮</b> menu at the top right.</li>
          <li>Tap <b>Install app</b> or <b>Add to Home screen</b>, then choose <b>Install</b>, not "Create shortcut".</li>
          <li>Open the new <b>WS ERP</b> icon. It runs full screen.</li>
        </ol>
      )}
    </Modal>
  );
}
