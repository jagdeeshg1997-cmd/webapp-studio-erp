// Settings → CRM & lead capture: website forms, auto-assignment, Google Sheet, lead API key, call script.
import { useState } from 'react';
import { KeyRound, RefreshCw, Trash2, Copy, Download } from 'lucide-react';
import { useApp, useFetch } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { Button, Card, Field, Switch, useUi } from './ui.jsx';
import { downloadTemplate } from './LeadImport.jsx';
import { LEAD_TEMPLATE_COLUMNS } from '../../shared/leadmap.js';

export default function CrmSettings() {
  const { settings, setSettings, lookups } = useApp();
  const { toast, confirm } = useUi();
  const [v, setV] = useState(settings.crm);
  const [busy, setBusy] = useState('');
  const [newKey, setNewKey] = useState('');
  const { data: cap, reload } = useFetch('/crm/capture');
  const team = lookups?.users || [];
  const endpoint = `${window.location.origin}/api/public/leads`;
  const set = (k, val) => setV({ ...v, [k]: val });

  const save = async (value = v) => {
    setBusy('save');
    try { setSettings(await api.put('/settings/crm', value)); toast('Settings saved'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const sync = async () => {
    setBusy('sync');
    try {
      if (v.sheet_url !== settings.crm.sheet_url) setSettings(await api.put('/settings/crm', v));
      const r = await api.post('/crm/sheet/sync');
      toast(`${r.added} new lead${r.added === 1 ? '' : 's'} added, ${r.duplicates} already in the CRM`);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); reload(); }
  };
  const makeKey = async () => {
    if (cap?.api_key_hint && !(await confirm({ title: 'Replace the API key?', message: 'The current key stops working straight away. Anything using it (like your AI agent) must be given the new key.', confirmLabel: 'Replace key', danger: true }))) return;
    const r = await api.post('/crm/api-key');
    setNewKey(r.key);
    reload();
  };
  const revoke = async () => {
    if (!(await confirm({ title: 'Turn off the lead API?', message: 'The key stops working straight away.', confirmLabel: 'Turn off', danger: true }))) return;
    await api.del('/crm/api-key');
    setNewKey('');
    reload();
  };
  const copy = (text) => navigator.clipboard?.writeText(text).then(() => toast('Copied'));
  const sheetRes = cap?.sheet_result;

  return (
    <div className="stack">
      <Card title="Who gets new leads" sub="Applies to leads from the website, the Google Sheet and the lead API. Website enquiries land in “New enquiry”; sheet and API leads land in “New lead (to pitch)”. All get today's follow-up.">
        <div className="form-grid">
          <Field label="Assign new leads to">
            <select className="select" value={v.assign || ''} onChange={(e) => set('assign', e.target.value)}>
              <option value="round_robin">Share equally between the team (round robin)</option>
              <option value="">Nobody (assign by hand)</option>
              {team.map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
            </select>
          </Field>
          {v.assign === 'round_robin' && (
            <Field label="Share between" hint="Leave all unticked to include every active team member">
              <div className="row wrap" style={{ gap: 12 }}>
                {team.map((u) => (
                  <label key={u.id} className="row small" style={{ gap: 6 }}>
                    <input type="checkbox" checked={(v.assign_pool || []).includes(u.id)}
                      onChange={(e) => set('assign_pool', e.target.checked ? [...(v.assign_pool || []), u.id] : (v.assign_pool || []).filter((x) => x !== u.id))} />{u.name}
                  </label>
                ))}
              </div>
            </Field>
          )}
        </div>
        <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" loading={busy === 'save'} onClick={() => save()}>Save</Button></div>
      </Card>

      <Card title="Website forms" sub="Enquiries from these websites go straight into the CRM. The Webapp Studio contact form and project planner are already linked.">
        <Field label="Allowed websites" hint="One per line, with https://. Add more sites or landing pages here later.">
          <textarea className="textarea mono" rows={3} value={v.website_origins || ''} onChange={(e) => set('website_origins', e.target.value)} />
        </Field>
        <div className="small mt16 mb8">To link another site's form, send the form fields as JSON to:</div>
        <div className="row" style={{ gap: 6 }}><code className="api-box grow">{endpoint}</code><Button size="sm" icon={Copy} onClick={() => copy(endpoint)} aria-label="Copy" /></div>
        <div className="api-box mt8">{`fetch('${endpoint}', {
  method: 'POST',
  headers: { 'content-type': 'text/plain' },
  body: JSON.stringify({ name, phone, email, company, city, service, message, _form: 'Landing page' })
});`}</div>
        <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" loading={busy === 'save'} onClick={() => save()}>Save</Button></div>
      </Card>

      <Card title="Google Sheet" sub="For leads your AI agent or team collect in a Google Sheet. New rows come in every hour; rows already in the CRM (same phone or email) are skipped.">
        <Field label="Google Sheet link" hint="In Google Sheets: Share → General access → Anyone with the link → Viewer. Then paste the link.">
          <input className="input" value={v.sheet_url || ''} onChange={(e) => set('sheet_url', e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
        </Field>
        <div className="mt16"><Switch checked={v.sheet_auto} onChange={(x) => set('sheet_auto', x)} label="Bring in new rows automatically every hour" /></div>
        <div className="small muted mt16">Columns the sheet should have (first row): <b>{LEAD_TEMPLATE_COLUMNS.join(', ')}</b>. Name and either Phone or Email are needed; any other columns are saved in the lead's notes.</div>
        {cap?.sheet_synced_at && (
          <div className={`alert ${sheetRes?.error ? 'error' : 'info'} mt16`}>
            Last checked {new Date(cap.sheet_synced_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}:{' '}
            {sheetRes?.error || `${sheetRes?.added ?? 0} added, ${sheetRes?.duplicates ?? 0} already in the CRM, ${sheetRes?.skipped ?? 0} skipped`}
          </div>
        )}
        <div className="row wrap mt16" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <Button icon={Download} onClick={downloadTemplate}>Column template</Button>
          <Button icon={RefreshCw} loading={busy === 'sync'} disabled={!v.sheet_url} onClick={sync}>Sync now</Button>
          <Button variant="primary" loading={busy === 'save'} onClick={() => save()}>Save</Button>
        </div>
      </Card>

      <Card title="Lead API" sub="Lets your AI lead agent (or any tool) send leads straight into the CRM, without a sheet.">
        {newKey ? (
          <div className="alert warn mb16"><KeyRound /><div style={{ minWidth: 0 }}>
            <div className="strong">Copy this key now. It won't be shown again.</div>
            <div className="row mt8" style={{ gap: 6 }}><code className="api-box grow">{newKey}</code><Button size="sm" icon={Copy} onClick={() => copy(newKey)} aria-label="Copy key" /></div>
          </div></div>
        ) : (
          <div className="small mb16">{cap?.api_key_hint ? <>API is <b>on</b>. Key: <code>{cap.api_key_hint}</code></> : 'API is off. Create a key to turn it on.'}</div>
        )}
        <div className="api-box">{`POST ${endpoint}
x-api-key: <your key>
content-type: application/json

{ "leads": [
  { "name": "Ravi Kumar", "company": "Sri Balaji Textiles", "phone": "+91 98765 43210",
    "email": "ravi@example.com", "city": "Hosur", "requirement": "Website with admin",
    "priority": "hot", "notes": "Found on Google Maps, 4.6★, no website" }
] }

→ { "added": 1, "duplicates": 0, "skipped": 0 }   (up to 500 leads per request)`}</div>
        <div className="row wrap mt16" style={{ justifyContent: 'flex-end', gap: 8 }}>
          {cap?.api_key_hint && <Button icon={Trash2} onClick={revoke}>Turn off</Button>}
          <Button variant="primary" icon={KeyRound} onClick={makeKey}>{cap?.api_key_hint ? 'Replace key' : 'Create API key'}</Button>
        </div>
      </Card>

      <Card title="Call script" sub="Shown to tele-callers in the Log call window. Placeholders: {name} {company} {interest} {me}">
        <textarea className="textarea" rows={10} value={v.call_script || ''} onChange={(e) => set('call_script', e.target.value)} />
        <div className="row mt16" style={{ justifyContent: 'flex-end' }}><Button variant="primary" loading={busy === 'save'} onClick={() => save()}>Save</Button></div>
      </Card>
    </div>
  );
}
