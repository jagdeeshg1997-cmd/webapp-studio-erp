import { useEffect, useState } from 'react';
import { MessageCircle, Mail, Download, Paperclip, AlertTriangle, CheckCircle2, Loader2, Share2 } from 'lucide-react';
import { Modal, Button, Field, Segmented, useUi } from './ui.jsx';
import { makePdf, downloadFile, canShareFiles } from '../lib/pdf.js';
import { renderTemplate, waTemplateKey } from '../lib/template.js';
import { api } from '../lib/api.js';
import { go } from '../lib/store.jsx';

const toBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = reject;
  r.readAsDataURL(file);
});

/**
 * Sends the PDF itself as an attachment (WhatsApp via the linked number, email via the mail service).
 * Nothing goes out until the person checks the recipient and message and presses Send.
 */
export default function ShareDialog({ refType, refId, type, number, client, vars, getElement, settings, onSent, onMarkSent, onClose }) {
  const { toast } = useUi();
  const t = settings.share;
  const [channel, setChannel] = useState(client?.phone ? 'whatsapp' : client?.email ? 'email' : 'whatsapp');
  const [phone, setPhone] = useState(client?.phone || '');
  const [email, setEmail] = useState(client?.email || '');
  const [message, setMessage] = useState(renderTemplate(t[waTemplateKey(type)] || t.wa_invoice, vars));
  const [subject, setSubject] = useState(renderTemplate(t.email_subject, vars));
  const [body, setBody] = useState(renderTemplate(t.email_body, vars));
  const [pdf, setPdf] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const filename = `${number}.pdf`;

  useEffect(() => {
    let alive = true;
    makePdf(getElement(), filename).then((f) => alive && setPdf(f)).catch((e) => alive && setErr(`Could not create the PDF: ${e.message}`));
    api.get('/sending/status').then((s) => {
      if (!alive) return;
      setStatus(s);
      if (!s.whatsapp.configured) setChannel((c) => (c === 'whatsapp' ? 'app' : c));
    }).catch(() => {});
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const wa = status?.whatsapp;
  const shareViaApp = async () => {
    setBusy(true); setErr('');
    try {
      await navigator.clipboard?.writeText(message).catch(() => {});
      if (canShareFiles(pdf)) {
        await navigator.share({ files: [pdf], text: message, title: `${number}` });
        toast('Shared. The message is also copied, so paste it if the app left it out.');
      } else {
        downloadFile(pdf);
        toast('This browser cannot open the app picker, so the PDF was downloaded and the message copied. Attach and paste them in your app.');
      }
      await onMarkSent?.();
      onClose();
    } catch (e) {
      if (e?.name !== 'AbortError') setErr(e.message || 'Could not open the share menu.');
    } finally { setBusy(false); }
  };

  const send = async () => {
    if (channel === 'app') return shareViaApp();
    setBusy(true); setErr('');
    try {
      const r = await api.post('/send', {
        ref_type: refType, ref_id: refId, channel, filename, pdf: await toBase64(pdf),
        to: channel === 'whatsapp' ? phone : email, message: channel === 'whatsapp' ? message : body, subject: channel === 'email' ? subject : null,
      });
      toast(r.status === 'sent' ? `Emailed ${filename} to ${email}`
        : wa?.state === 'connected' ? `Sending ${filename} on WhatsApp…` : 'Queued. It sends as soon as WhatsApp is linked.');
      onSent?.();
      onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const ready = !!pdf && (channel === 'app' || (channel === 'whatsapp' ? phone.replace(/\D/g, '').length >= 10 : /@/.test(email)))
    && !(channel === 'email' && status && !status.email.configured);

  return (
    <Modal title={`Send ${number}`} sub="Check the details. Nothing is sent until you press Send." onClose={onClose} wide
      footer={<>
        <Button icon={Download} className="left" onClick={() => pdf && downloadFile(pdf)} disabled={!pdf}>Download PDF</Button>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant={channel === 'whatsapp' ? 'wa' : 'primary'} icon={channel === 'whatsapp' ? MessageCircle : channel === 'app' ? Share2 : Mail} onClick={send} loading={busy} disabled={!ready}>
          {channel === 'whatsapp' ? 'Send PDF on WhatsApp' : channel === 'app' ? 'Choose app and share' : 'Send PDF by email'}
        </Button>
      </>}>
      <div className="stack">
        <Segmented value={channel} onChange={setChannel} items={[{ value: 'whatsapp', label: 'WhatsApp (auto)', icon: MessageCircle }, { value: 'email', label: 'Email', icon: Mail }, { value: 'app', label: 'Share via app…', icon: Share2 }]} />
        {err && <div className="alert error"><AlertTriangle />{err}</div>}

        {channel === 'whatsapp' && wa && !wa.configured && <div className="alert warn"><AlertTriangle /><div>WhatsApp sending isn't set up on the server yet. Messages will wait in the queue. See Settings → WhatsApp & Email.</div></div>}
        {channel === 'whatsapp' && wa?.configured && wa.state !== 'connected' && (
          <div className="alert warn"><AlertTriangle /><div>WhatsApp is not linked right now{wa.online ? '' : ' (the helper app is offline)'}. You can still send: it waits in the queue and goes out once WhatsApp is linked. <a href="#/settings/sending" onClick={onClose}>Link WhatsApp</a></div></div>
        )}
        {channel === 'whatsapp' && wa?.state === 'connected' && <div className="alert info"><CheckCircle2 />Sending from your linked WhatsApp {wa.linked_as ? `(+${wa.linked_as})` : ''}.</div>}
        {channel === 'email' && status && !status.email.configured && <div className="alert warn"><AlertTriangle /><div>Email sending isn't set up yet. Add the RESEND_API_KEY secret in Cloudflare (see README), then try again.</div></div>}

        {channel === 'app' && (
          <div className="alert info"><Share2 /><div>Opens your device's share menu with the PDF attached, so you can pick WhatsApp, WhatsApp Business, Gmail, Outlook or any other app and choose the contact there. Works on phones and in Chrome or Edge on Windows and Mac. Where it isn't available, the PDF downloads instead. The message is copied too, in case the app leaves it out.</div></div>
        )}
        {channel === 'app' ? (
          <Field label="Message" hint="WhatsApp shows *text* in bold."><textarea className="textarea" rows={12} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
        ) : channel === 'whatsapp' ? (
          <>
            <Field label="WhatsApp number" hint="10-digit Indian numbers get +91 added automatically."><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" /></Field>
            <Field label="Message sent with the PDF" hint="WhatsApp shows *text* in bold."><textarea className="textarea" rows={12} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
          </>
        ) : (
          <>
            <Field label="To"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@example.com" /></Field>
            <Field label="Subject"><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
            <Field label="Message"><textarea className="textarea" rows={11} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          </>
        )}
        <div className="row card" style={{ padding: '10px 14px', boxShadow: 'none' }}>
          <Paperclip size={16} color="#5B636B" />
          <span className="grow small"><b>{filename}</b> {pdf ? <span className="muted">· {Math.round(pdf.size / 1024)} KB · attached</span> : <span className="muted">· preparing PDF…</span>}</span>
          {!pdf && !err && <Loader2 size={16} style={{ animation: 'spin .7s linear infinite' }} />}
        </div>
      </div>
    </Modal>
  );
}

export { go };
