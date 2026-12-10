import { Fragment, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Save, Package, UserPlus, Eye, EyeOff } from 'lucide-react';
import { settingsFor, getBranchFilter } from '../lib/branch.js';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { money, todayISO, addDays } from '../lib/format.js';
import { Button, Card, Field, Switch, Loading, Modal, useUi } from '../components/ui.jsx';
import { FormDrawer, CustomFieldInputs } from '../components/FormDrawer.jsx';
import DocumentSheet from '../components/DocumentSheet.jsx';
import { ScaledSheet } from './Documents.jsx';
import { clientSchema } from './Clients.jsx';
import { computeTotals, DOC_LABELS } from '../../shared/calc.js';

const blankItem = (gst) => ({ name: '', description: '', kind: 'one_time', qty: 1, market_price: 0, rate: 0, gst_rate: gst.default_rate, sac: gst.sac });

export default function DocumentEditor({ id, query = {} }) {
  const { settings: appSettings, lookups, refresh, branches, branchById, user } = useApp();
  const { toast } = useUi();
  const existing = useFetch(id ? `/documents/${id}` : null);
  const [doc, setDoc] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [picker, setPicker] = useState(false);
  const [newClient, setNewClient] = useState(false);
  const [preview, setPreview] = useState(true);

  useEffect(() => {
    if (id) {
      if (existing.data) setDoc({ ...existing.data, extra: existing.data.extra || {} });
      return;
    }
    const type = query.type || 'quotation';
    const client = lookups.clients.find((c) => c.id === Number(query.client));
    const date = todayISO();
    setDoc({
      type, client_id: client?.id || '', date, attn: client?.contact_person || '',
      due_date: type === 'quotation' ? addDays(date, Number(appSettings.documents.quotation_validity_days) || 15)
        : type === 'invoice' ? addDays(date, Number(appSettings.documents.invoice_due_days) || 7) : '',
      items: [], discount: 0, apply_gst: appSettings.gst.registered ? 1 : 0,
      gst_mode: client && client.state && client.state !== appSettings.business.state ? 'inter' : 'intra',
      terms: appSettings.terms[type] || '', notes: '', package_note: '', title: '', project_id: '',
      extra: { show_savings: type === 'quotation' },
      // New documents go to the user's own branch, or the branch picked in the top bar.
      branch_id: user.branch_id || (/^\d+$/.test(getBranchFilter()) ? Number(getBranchFilter()) : null),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, existing.data]);

  const totals = useMemo(() => (doc ? computeTotals(doc) : null), [doc]);
  if (!doc) return <Loading />;
  const settings = settingsFor(appSettings, branchById(doc.branch_id));

  const set = (k, v) => setDoc((d) => ({ ...d, [k]: v }));
  const setItem = (i, k, v) => setDoc((d) => ({ ...d, items: d.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)) }));
  const move = (i, dir) => setDoc((d) => {
    const items = [...d.items];
    const j = i + dir;
    if (j < 0 || j >= items.length) return d;
    [items[i], items[j]] = [items[j], items[i]];
    return { ...d, items };
  });
  const client = lookups.clients.find((c) => c.id === Number(doc.client_id));
  const pickClient = (cid) => {
    const c = lookups.clients.find((x) => x.id === Number(cid));
    setDoc((d) => ({ ...d, client_id: cid, attn: c?.contact_person || d.attn,
      gst_mode: c?.state && c.state !== settings.business.state ? 'inter' : 'intra' }));
  };
  const addService = (s) => {
    setDoc((d) => ({ ...d, items: [...d.items, { service_id: s.id, name: s.name, description: s.description || '', kind: s.kind, qty: 1,
      market_price: s.market_price, rate: s.price, gst_rate: s.gst_rate, sac: s.sac }] }));
    setPicker(false);
  };

  const save = async () => {
    setSaving(true); setErr('');
    try {
      const body = { ...doc, items: doc.items.filter((it) => it.name.trim()) };
      const r = id ? await api.put(`/documents/${id}`, body) : await api.post('/documents', body);
      toast(id ? 'Saved' : `${DOC_LABELS[doc.type]} ${r.number} created`);
      go(`/doc/${r.id}`);
    } catch (e) { setErr(e.message); window.scrollTo(0, 0); } finally { setSaving(false); }
  };

  const fullClient = client ? { ...client } : null;
  const kind = DOC_LABELS[doc.type];

  return (
    <>
      <div className="crumbs"><a href={`#/${doc.type === 'sale_order' ? 'sale-orders' : doc.type + 's'}`}>{kind}s</a> / <span>{id ? doc.number : 'New'}</span></div>
      <div className="page-head">
        <div><h1>{id ? `Edit ${doc.number}` : `New ${kind.toLowerCase()}`}</h1><p>The preview updates as you type.</p></div>
        <div className="page-actions">
          <Button icon={preview ? EyeOff : Eye} onClick={() => setPreview(!preview)} className="hide-sm">{preview ? 'Hide preview' : 'Show preview'}</Button>
          <Button onClick={() => (id ? go(`/doc/${id}`) : history.back())}>Cancel</Button>
          <Button variant="primary" icon={Save} onClick={save} loading={saving}>Save {kind.toLowerCase()}</Button>
        </div>
      </div>
      {err && <div className="alert error mb16">{err}</div>}

      <div className="editor-layout" style={preview ? undefined : { gridTemplateColumns: '1fr' }}>
        <div className="stack">
          <Card title="Client & dates">
            <div className="form-grid">
              <Field label="Client" required className="full">
                <div className="row">
                  <select className="select" value={doc.client_id || ''} onChange={(e) => pickClient(e.target.value)}>
                    <option value="">Select client…</option>
                    {lookups.clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? ` · ${c.city}` : ''}</option>)}
                  </select>
                  <Button icon={UserPlus} onClick={() => setNewClient(true)} title="New client" />
                </div>
              </Field>
              {branches.length > 0 && !user.branch_id && !id && (
                <Field label="Branch" hint="Sets the address, WhatsApp number and numbering on this document.">
                  <select className="select" value={doc.branch_id || ''} onChange={(e) => set('branch_id', e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Main office</option>
                    {branches.filter((b) => b.active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Attention (contact)"><input className="input" value={doc.attn || ''} onChange={(e) => set('attn', e.target.value)} placeholder="e.g. Mrs. Nandhini" /></Field>
              <Field label="Project">
                <select className="select" value={doc.project_id || ''} onChange={(e) => set('project_id', e.target.value)}>
                  <option value="">None</option>
                  {lookups.projects.filter((p) => !doc.client_id || p.client_id === Number(doc.client_id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="Date"><input className="input" type="date" value={doc.date} onChange={(e) => set('date', e.target.value)} /></Field>
              <Field label={doc.type === 'quotation' ? 'Valid until' : doc.type === 'invoice' ? 'Due date' : 'Delivery by'}>
                <input className="input" type="date" value={doc.due_date || ''} onChange={(e) => set('due_date', e.target.value)} />
              </Field>
              <Field label="Subject (optional)" className="full"><input className="input" value={doc.title || ''} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Website and local SEO" /></Field>
            </div>
          </Card>

          <Card title="Services" sub={`${doc.items.length} item${doc.items.length === 1 ? '' : 's'}`}
            actions={<><Button size="sm" icon={Package} onClick={() => setPicker(true)}>From catalogue</Button><Button size="sm" icon={Plus} onClick={() => set('items', [...doc.items, blankItem(settings.gst)])}>Custom line</Button></>}>
            {doc.items.length === 0 ? (
              <div className="empty" style={{ padding: 24 }}>
                <div className="small">Pick services from your catalogue (prices from your quotation) or add a custom line.</div>
                <div className="row mt16" style={{ justifyContent: 'center' }}><Button variant="primary" icon={Package} onClick={() => setPicker(true)}>Pick services</Button></div>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="items-tbl" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
                  <thead><tr><th>Service</th><th style={{ width: 64 }}>Qty</th><th style={{ width: 104 }}>Market ₹</th><th style={{ width: 104 }}>Our price ₹</th>{doc.apply_gst ? <th style={{ width: 70 }}>GST %</th> : null}<th style={{ width: 96 }} className="right">Amount</th><th style={{ width: 70 }} /></tr></thead>
                  <tbody>
                    {doc.items.map((it, i) => (
                      <tr key={i}>
                        <td>
                          <input className="input sm" value={it.name} onChange={(e) => setItem(i, 'name', e.target.value)} placeholder="Service name" />
                          <input className="input sm mt8" value={it.description || ''} onChange={(e) => setItem(i, 'description', e.target.value)} placeholder="Description (optional)" style={{ fontSize: 12 }} />
                          <div className="kind-toggle">
                            <button type="button" className={it.kind !== 'monthly' ? 'on' : ''} onClick={() => setItem(i, 'kind', 'one_time')}>One-time</button>
                            <button type="button" className={it.kind === 'monthly' ? 'on' : ''} onClick={() => setItem(i, 'kind', 'monthly')}>Monthly</button>
                          </div>
                        </td>
                        <td><input className="input sm num" type="number" min="0" step="any" value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} /></td>
                        <td><input className="input sm num" type="number" min="0" step="any" value={it.market_price} onChange={(e) => setItem(i, 'market_price', e.target.value)} /></td>
                        <td><input className="input sm num" type="number" min="0" step="any" value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} /></td>
                        {doc.apply_gst ? <td><select className="select input sm" value={it.gst_rate} onChange={(e) => setItem(i, 'gst_rate', Number(e.target.value))}>{[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}</option>)}</select></td> : null}
                        <td className="right mono strong" style={{ paddingTop: 12 }}>{money(totals.items[i]?.amount)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <Button size="sm" variant="ghost" icon={ArrowUp} onClick={() => move(i, -1)} aria-label="Move up" />
                          <Button size="sm" variant="ghost" icon={ArrowDown} onClick={() => move(i, 1)} aria-label="Move down" />
                          <Button size="sm" variant="ghost" icon={Trash2} onClick={() => set('items', doc.items.filter((_, j) => j !== i))} aria-label="Remove" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Totals & tax">
            <div className="grid g2">
              <div className="stack" style={{ gap: 12 }}>
                <Switch checked={!!doc.apply_gst} onChange={(v) => set('apply_gst', v ? 1 : 0)} label="Charge GST on this document" />
                {!settings.gst.registered && doc.apply_gst ? <div className="alert warn small">GST is not switched on in Settings. Only charge GST once you are registered.</div> : null}
                {doc.apply_gst ? (
                  <Field label="Tax type" hint={client?.state ? `Client is in ${client.state}.` : undefined}>
                    <select className="select" value={doc.gst_mode} onChange={(e) => set('gst_mode', e.target.value)}>
                      <option value="intra">CGST + SGST (same state)</option>
                      <option value="inter">IGST (other state)</option>
                    </select>
                  </Field>
                ) : null}
                <Field label="Discount (₹)"><input className="input num" type="number" min="0" value={doc.discount} onChange={(e) => set('discount', e.target.value)} /></Field>
                <Switch checked={doc.extra?.show_savings ?? doc.type === 'quotation'} onChange={(v) => set('extra', { ...doc.extra, show_savings: v })} label="Show market price and “You save” columns" />
                {doc.type === 'quotation' && <Switch checked={!!doc.extra?.hide_total} onChange={(v) => set('extra', { ...doc.extra, hide_total: v })} label="Hide grand total (options / price-list quotation)" />}
              </div>
              <div className="totals" style={{ alignSelf: 'start' }}>
                <span className="muted">Subtotal</span><span className="right mono">{money(totals.subtotal)}</span>
                {totals.discount > 0 && <><span className="muted">Discount</span><span className="right mono">− {money(totals.discount)}</span></>}
                {totals.breakdown.map((b) => <Fragment key={b.label}><span className="muted">{b.label}</span><span className="right mono">{money(b.amount, { decimals: true })}</span></Fragment>)}
                {totals.round_off !== 0 && <><span className="muted">Round off</span><span className="right mono">{money(totals.round_off, { decimals: true })}</span></>}
                <span className="grand">Total</span><span className="grand right mono">{money(totals.total)}</span>
                {totals.market_total > totals.subtotal && <><span className="muted small">Client saves vs market</span><span className="right small" style={{ color: 'var(--blue-d)', fontWeight: 600 }}>{money(totals.market_total - totals.subtotal)}</span></>}
              </div>
            </div>
          </Card>

          <Card title="Notes & terms">
            <div className="form-grid">
              {doc.type === 'quotation' && <Field label="Recommended package (optional)" className="full" hint="Shown in the navy box, like your quotation.">
                <textarea className="textarea" rows={3} value={doc.package_note || ''} onChange={(e) => set('package_note', e.target.value)} placeholder="Website (1) + GMB setup (4) + AI Search (5)&#10;₹32,000 (market ₹56,000)" /></Field>}
              <Field label="Terms (one per line)" className="full"><textarea className="textarea" rows={5} value={doc.terms || ''} onChange={(e) => set('terms', e.target.value)} /></Field>
              <Field label="Note to client" className="full"><textarea className="textarea" rows={2} value={doc.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
              <CustomFieldInputs module="documents" extra={doc.extra || {}} onChange={(x) => set('extra', x)} />
            </div>
          </Card>
          <div className="row" style={{ justifyContent: 'flex-end' }}><Button variant="primary" icon={Save} onClick={save} loading={saving}>Save {kind.toLowerCase()}</Button></div>
        </div>

        {preview && (
          <div className="preview-sticky hide-sm">
            <div className="preview-box"><ScaledSheet><DocumentSheet doc={{ ...doc, number: doc.number || 'Assigned on save' }} client={fullClient} settings={settings} /></ScaledSheet></div>
          </div>
        )}
      </div>

      {picker && (
        <Modal title="Add services" sub="Prices come from Services & Prices. You can adjust them after adding." onClose={() => setPicker(false)} wide>
          {['one_time', 'monthly'].map((k) => (
            <div key={k} className="mb16">
              <div className="eyebrow mb8">{k === 'monthly' ? 'Monthly services' : 'One-time services'}</div>
              <div className="service-pick">
                {lookups.services.filter((s) => s.kind === k && s.active).map((s) => (
                  <button key={s.id} type="button" onClick={() => addService(s)}>
                    <div className="strong small">{s.name}</div>
                    <div className="small"><span className="muted" style={{ textDecoration: 'line-through' }}>{money(s.market_price)}</span> <b>{money(s.price)}</b>{k === 'monthly' ? '/mo' : ''}</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Modal>
      )}
      {newClient && <FormDrawer title="New client" resource="clients" module="clients" schema={clientSchema} wide initial={{ state: 'Tamil Nadu' }}
        onClose={() => setNewClient(false)} onSaved={async (c) => { await refresh(); if (c) pickClient(c.id); }} />}
    </>
  );
}
