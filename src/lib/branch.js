// Branches stay invisible until one is added. A record without a branch belongs to the main office.
const KEY = 'ws_branch';
export const getBranchFilter = () => localStorage.getItem(KEY) || '';
export function setBranchFilter(v) {
  if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY);
}

/** Settings as seen on a branch's documents: its address, phone, WhatsApp, GSTIN and bank/UPI replace the main ones. */
export function settingsFor(settings, branch) {
  if (!branch) return settings;
  const pick = (v, fallback) => (v === null || v === undefined || v === '' ? fallback : v);
  const b = settings.business;
  const hasOwnBank = !!(branch.upi_id || branch.account_no);
  return {
    ...settings,
    business: {
      ...b,
      branch: branch.name,
      address: pick(branch.address, b.address), city: pick(branch.city, b.city), state: pick(branch.state, b.state),
      pincode: pick(branch.pincode, b.pincode), phone: pick(branch.phone, b.phone), email: pick(branch.email, b.email),
      whatsapp: pick(branch.whatsapp, pick(branch.phone, b.whatsapp)),
    },
    gst: branch.gstin ? { ...settings.gst, gstin: branch.gstin } : settings.gst,
    bank: hasOwnBank ? {
      ...settings.bank, upi_id: branch.upi_id || '', account_name: branch.account_name || branch.name,
      bank_name: branch.bank_name || '', account_no: branch.account_no || '', ifsc: branch.ifsc || '', branch: '',
    } : settings.bank,
  };
}
