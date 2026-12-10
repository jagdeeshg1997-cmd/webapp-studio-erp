import { useState } from 'react';
import { MessageCircle, Mail, Download, Share2, Info } from 'lucide-react';
import { Modal, Button, Field, Segmented, useUi } from './ui.jsx';
import { makePdf, downloadFile, canShareFiles } from '../lib/pdf.js';
import { cleanPhone, fillTemplate, num } from '../lib/format.js';

/**
 * Nothing is sent automatically. The person checks the recipient and message,
 * then presses Send, which opens WhatsApp / their mail app (or the phone's share sheet) with the PDF.
 */
export default function ShareDialog({ kind, number, total, client, link, getElement, templates, onSent, onClose }) {
  const { toast } = useUi();
  const vars = { client: client?.contact_person || client?.name || '', doc: kind, number, total: num(total), link };
  const [channel, setChannel] = useState('whatsapp');
  const [phone, setPhone] = useState(client?.phone || '');
  const [email, setEmail] = useState(client?.email || '');
  const [message, setMessage] = useState(fillTemplate(templates.whatsapp_message, vars));
  const [subject, setSubject] = useState(fillTemplate(templates.email_subject, vars));
  const [body, setBody] = useState(fillTemplate(templates.email_body, vars));
  const [busy, setBusy] = useState(false);
  const filename = `${number}.pdf`;

  const pdf = async () => makePdf(getElement(), filename);

  const send = async () => {
    setBusy(true);
    try {
      await onSent?.();
      const file = await pdf();
      const text = channel === 'whatsapp' ? message : `${subject}\n\n${body}`;
      if (canShareFiles(file) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({ files: [file], text, title: subject });
      } else {
        downloadFile(file);
        if (channel === 'whatsapp') {
          window.open(`https://wa.me/${cleanPhone(phone)}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
        } else {
          window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        }
      }
      toast(channel === 'whatsapp' ? 'WhatsApp opened with your message' : 'Email draft opened');
      onClose();
    } catch (e) {
      if (e?.name !== 'AbortError') toast(e.message || 'Could not share', 'error');
    } finally { setBusy(false); }
  };

  const download = async () => {
    setBusy(true);
    try { downloadFile(await pdf()); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Modal title={`Send ${kind} ${number}`} sub="Check the details below. Nothing is sent until you press Send." onClose={onClose} wide
      footer={<>
        <Button icon={Download} className="left" onClick={download} loading={busy}>Download PDF</Button>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant={channel === 'whatsapp' ? 'wa' : 'primary'} icon={channel === 'whatsapp' ? MessageCircle : Mail} onClick={send} loading={busy}
          disabled={channel === 'whatsapp' ? !cleanPhone(phone) : !email}>
          {channel === 'whatsapp' ? 'Send on WhatsApp' : 'Send by email'}
        </Button>
      </>}>
      <div className="stack">
        <Segmented value={channel} onChange={setChannel} items={[{ value: 'whatsapp', label: 'WhatsApp', icon: MessageCircle }, { value: 'email', label: 'Email', icon: Mail }]} />
        {channel === 'whatsapp' ? (
          <>
            <Field label="WhatsApp number" hint="10-digit Indian numbers get +91 added automatically."><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            <Field label="Message"><textarea className="textarea" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
          </>
        ) : (
          <>
            <Field label="To"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Subject"><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
            <Field label="Message"><textarea className="textarea" rows={7} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          </>
        )}
        <div className="alert info">
          <Info />
          <div>
            On a phone, Send opens the share sheet with the PDF attached, so pick {channel === 'whatsapp' ? 'WhatsApp' : 'your mail app'}.
            On a computer, the PDF downloads and {channel === 'whatsapp' ? 'WhatsApp Web opens with the message; attach the PDF there' : 'your email app opens; attach the downloaded PDF'}.
            The message also includes a link where the client can view and download it.
          </div>
        </div>
      </div>
    </Modal>
  );
}

export { Share2 };
