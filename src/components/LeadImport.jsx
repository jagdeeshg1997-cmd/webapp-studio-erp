// Bring leads in from an Excel / CSV file, rows pasted from a spreadsheet, or the linked Google Sheet.
import { useMemo, useState } from 'react';
import { Upload, FileSpreadsheet, Download, RefreshCw, CheckCircle2, Contact, Smartphone } from 'lucide-react';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { Button, Drawer, Field, Tabs, useUi } from './ui.jsx';
import { readXlsx } from '../lib/xlsx.js';
import { canPickContacts, pickContacts, parseVcf } from '../lib/contacts.js';
import { parseTable, arraysToObjects, rowToLead, LEAD_TEMPLATE_COLUMNS } from '../../shared/leadmap.js';

const SAMPLE = [
  ['Ravi Kumar', 'Sri Balaji Textiles', '+91 98765 43210', 'ravi@balajitex.in', 'Hosur', 'Website with admin dashboard', 'AI lead agent', 'Hot', '60000', 'Runs 2 shops, wants online catalogue'],
];

export function downloadTemplate() {
  const esc = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv = [LEAD_TEMPLATE_COLUMNS, ...SAMPLE].map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv' }));
  a.download = 'lead-import-template.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function LeadImport({ onClose, onDone, initialTab = 'file' }) {
  const { lookups, isAdmin, settings, setSettings } = useApp();
  const { toast } = useUi();
  const [tab, setTab] = useState(initialTab);
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [paste, setPaste] = useState('');
  const [source, setSource] = useState('Lead sheet');
  const [leadType, setLeadType] = useState('prospect');
  const [assign, setAssign] = useState('round_robin');
  const [pool, setPool] = useState([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [sheetUrl, setSheetUrl] = useState(settings?.crm?.sheet_url || '');
  const team = lookups?.users || [];

  const mapped = useMemo(() => (rows || []).map(rowToLead), [rows]);
  const valid = mapped.filter(Boolean).length;

  const onFile = async (f) => {
    if (!f) return;
    setResult(null);
    setFileName(f.name);
    try {
      if (/\.xlsx$/i.test(f.name)) setRows(arraysToObjects(await readXlsx(f)));
      else if (/\.(csv|tsv|txt)$/i.test(f.name)) setRows(parseTable(await f.text()));
      else throw new Error('Choose an .xlsx or .csv file. For an old .xls file, open it and save as .xlsx or CSV first.');
    } catch (e) { setRows(null); toast(e.message, 'error'); }
  };

  const fromPhone = async () => {
    try {
      const picked = await pickContacts();
      if (!picked.length) return;
      setResult(null); setFileName('phone contacts'); setSource('Phone contacts'); setRows(picked);
    } catch (e) { if (e?.name !== 'AbortError') toast('Could not open your contacts. Try the contacts file option below.', 'error'); }
  };
  const fromVcf = async (f) => {
    if (!f) return;
    setResult(null);
    const r = parseVcf(await f.text());
    if (!r.length) return toast('No contacts with a phone number or email were found in that file.', 'error');
    setFileName(f.name); setSource('Phone contacts'); setRows(r);
  };

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post('/leads/import', { rows, source, lead_type: leadType, assign: assign === 'none' ? '' : assign, pool, label: fileName || 'pasted rows' });
      setResult(r);
      onDone();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  const sync = async () => {
    setBusy(true);
    try {
      if (isAdmin && sheetUrl !== (settings?.crm?.sheet_url || '')) {
        setSettings(await api.put('/settings/crm', { ...settings.crm, sheet_url: sheetUrl.trim() }));
      }
      const r = await api.post('/crm/sheet/sync');
      setResult(r);
      onDone();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Drawer title="Import leads" sub="From Excel, CSV, a copied spreadsheet, or your Google Sheet" onClose={onClose} wide
      footer={tab !== 'sheet' && !result ? <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Upload} disabled={!valid} loading={busy} onClick={run}>Import {valid || ''} lead{valid === 1 ? '' : 's'}</Button>
      </> : <Button onClick={onClose}>Close</Button>}>
      <div className="stack">
        <Tabs value={tab} onChange={(t) => { setTab(t); setRows(null); setResult(null); }} items={[
          { value: 'contacts', label: 'Phone contacts' }, { value: 'file', label: 'Excel / CSV' }, { value: 'paste', label: 'Paste rows' }, { value: 'sheet', label: 'Google Sheet' }]} />

        {result ? (
          <div className="alert success"><CheckCircle2 /><div>
            <div className="strong">{result.added} new lead{result.added === 1 ? '' : 's'} added</div>
            <div className="small">{result.duplicates} already in the CRM (skipped){result.skipped ? ` · ${result.skipped} row${result.skipped === 1 ? '' : 's'} without a phone or email (skipped)` : ''}. They are on the pipeline and on the tele-calling desk for today.</div>
          </div></div>
        ) : (
          <>
            {tab === 'contacts' && (
              <div className="stack">
                {canPickContacts() && (
                  <button type="button" className="dropzone" onClick={fromPhone}>
                    <Smartphone size={28} />
                    <div className="strong">Choose from my phone contacts</div>
                    <div className="small muted">Tick the people to add. Only the name, number and email you pick are added.</div>
                  </button>
                )}
                <label className="dropzone">
                  <Contact size={28} />
                  <div className="strong">{fileName && fileName !== 'phone contacts' ? fileName : 'Upload a contacts file (.vcf)'}</div>
                  <div className="small muted">{canPickContacts() ? 'Or export contacts as a .vcf file and upload it.' : 'On iPhone: Contacts → select contacts → Share → save the .vcf file, then upload it here. On Android, open this page in Chrome to pick contacts directly.'}</div>
                  <input type="file" accept=".vcf,text/vcard,text/x-vcard" onChange={(e) => fromVcf(e.target.files[0])} />
                </label>
              </div>
            )}
            {tab === 'file' && (
              <label className="dropzone">
                <FileSpreadsheet size={28} />
                <div className="strong">{fileName || 'Choose an Excel (.xlsx) or CSV file'}</div>
                <div className="small muted">The first sheet is read. The first row must be the column names.</div>
                <input type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={(e) => onFile(e.target.files[0])} />
              </label>
            )}
            {tab === 'paste' && (
              <Field label="Copy the rows in Excel or Google Sheets (with the header row) and paste here">
                <textarea className="textarea mono" rows={7} value={paste} placeholder={LEAD_TEMPLATE_COLUMNS.join('\t')}
                  onChange={(e) => { setPaste(e.target.value); setRows(e.target.value.trim() ? parseTable(e.target.value) : null); }} />
              </Field>
            )}
            {tab === 'sheet' && (
              <div className="stack">
                <div className="small">New rows in your Google Sheet come into the CRM automatically every hour. Rows whose phone or email is already in the CRM are skipped, so your agent can keep adding to the same sheet.</div>
                <ol className="small steps">
                  <li>In Google Sheets, click <b>Share</b> → General access → <b>Anyone with the link</b> → Viewer.</li>
                  <li>Copy the link and paste it below. The first tab is read unless the link points to another tab.</li>
                </ol>
                <Field label="Google Sheet link">
                  <input className="input" value={sheetUrl} disabled={!isAdmin} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
                </Field>
                {!isAdmin && <div className="tiny muted">Only an admin can change the link.</div>}
                <div><Button variant="primary" icon={RefreshCw} loading={busy} disabled={!sheetUrl.trim()} onClick={sync}>{isAdmin ? 'Save and sync now' : 'Sync now'}</Button></div>
              </div>
            )}

            {tab !== 'contacts' && <div className="row wrap" style={{ gap: 8 }}>
              <Button size="sm" variant="ghost" icon={Download} onClick={downloadTemplate}>Download column template</Button>
              <span className="tiny muted">Columns: {LEAD_TEMPLATE_COLUMNS.join(', ')}. Other columns are kept in the lead's notes.</span>
            </div>}

            {tab !== 'sheet' && rows && (
              <>
                <div className="small"><b>{rows.length}</b> row{rows.length === 1 ? '' : 's'} found · <b>{valid}</b> with a phone or email{rows.length - valid > 0 ? ` · ${rows.length - valid} will be skipped` : ''}</div>
                <div className="table-wrap card" style={{ boxShadow: 'none' }}>
                  <table className="tbl">
                    <thead><tr><th>Name</th><th>Company</th><th>Phone</th><th>Email</th><th>City</th><th>Need</th></tr></thead>
                    <tbody>{mapped.slice(0, 6).map((l, i) => l ? (
                      <tr key={i}><td>{l.name}</td><td>{l.company}</td><td>{l.phone}</td><td>{l.email}</td><td>{l.city}</td><td className="small">{l.service_interest}</td></tr>
                    ) : <tr key={i}><td colSpan={6} className="small muted">Row {i + 2}: no phone or email, will be skipped</td></tr>)}</tbody>
                  </table>
                </div>
                <div className="form-grid">
                  <Field label="These are">
                    <select className="select" value={leadType} onChange={(e) => setLeadType(e.target.value)}>
                      <option value="prospect">New leads</option>
                      <option value="enquiry">Enquiries</option>
                    </select>
                  </Field>
                  <Field label="Source name" hint="Used when a row has no Source column"><input className="input" value={source} onChange={(e) => setSource(e.target.value)} /></Field>
                  <Field label="Assign to">
                    <select className="select" value={assign} onChange={(e) => setAssign(e.target.value)}>
                      <option value="round_robin">Share equally (round robin)</option>
                      <option value="none">Nobody for now</option>
                      {team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </Field>
                  {assign === 'round_robin' && team.length > 1 && (
                    <Field label="Share between" className="full" hint="Leave all unticked to share between the whole team">
                      <div className="row wrap" style={{ gap: 12 }}>
                        {team.map((u) => (
                          <label key={u.id} className="row small" style={{ gap: 6 }}>
                            <input type="checkbox" checked={pool.includes(u.id)} onChange={(e) => setPool(e.target.checked ? [...pool, u.id] : pool.filter((x) => x !== u.id))} />{u.name}
                          </label>
                        ))}
                      </div>
                    </Field>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}
