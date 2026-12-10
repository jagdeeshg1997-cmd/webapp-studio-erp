// Defaults taken from the Webapp Studio quotation and logo system.
export const DEFAULT_SETTINGS = {
  business: {
    name: 'Webapp Studio',
    owner: 'Jagdeesh G',
    phone: '+91 96889 77145',
    email: 'jagi@webappstudio.in',
    website: 'www.webappstudio.in',
    address: '#32-A, Opp. Murugar Temple, Periyar Nagar',
    city: 'Hosur',
    pincode: '635109',
    state: 'Tamil Nadu',
    pan: '',
  },
  gst: { registered: false, gstin: '', default_rate: 18, sac: '998314', show_note_when_unregistered: true },
  numbering: { prefix: 'WS', quotation: 'Q', sale_order: 'SO', invoice: 'INV', payment_in: 'RCT', payment_out: 'PAY', expense: 'EXP' },
  bank: { account_name: 'Webapp Studio', bank_name: '', account_no: '', ifsc: '', branch: '', upi_id: '' },
  documents: { quotation_validity_days: 15, invoice_due_days: 7 },
  terms: {
    quotation: 'GST at 18% extra on all amounts.\nDomain & hosting billed separately at actual cost.\n50% advance to start, balance on delivery.\nMonthly services billed in advance; minimum 3 months.\nMarket prices are typical rates for similar services in the Hosur–Bengaluru region.',
    sale_order: '50% advance to start, balance on delivery.\nDomain & hosting billed separately at actual cost.\nMonthly services billed in advance; minimum 3 months.',
    invoice: 'Please pay within the due date.\nPayments by UPI or bank transfer to the account shown.\nThis is a computer generated document.',
  },
  automation: { auto_draft_subscriptions: false },
  portal: { enabled: true, show_tasks: true, show_documents: true },
  share: {
    whatsapp_message: 'Hello {client}, please find your {doc} {number} from Webapp Studio for ₹{total}. View or download: {link}',
    email_subject: '{doc} {number} from Webapp Studio',
    email_body: 'Dear {client},\n\nPlease find your {doc} {number} for ₹{total}.\nYou can view and download it here: {link}\n\nThank you,\nJagdeesh G\nWebapp Studio\n+91 96889 77145',
  },
};

export const DEFAULT_CATEGORIES = [
  ['lead_source', 'Website', '#2F80ED'], ['lead_source', 'Referral', '#16A34A'], ['lead_source', 'Instagram', '#DB2777'],
  ['lead_source', 'Google Business', '#F59E0B'], ['lead_source', 'Walk-in', '#7C3AED'], ['lead_source', 'WhatsApp', '#059669'],
  ['expense', 'Domain & Hosting', '#2F80ED'], ['expense', 'Software & Tools', '#7C3AED'], ['expense', 'Marketing', '#DB2777'],
  ['expense', 'Freelancer', '#F59E0B'], ['expense', 'Office & Rent', '#0B2A4A'], ['expense', 'Internet & Phone', '#0891B2'],
  ['expense', 'Travel', '#65A30D'], ['expense', 'Miscellaneous', '#64748B'],
  ['payment_out', 'Vendor payment', '#0B2A4A'], ['payment_out', 'Salary', '#7C3AED'], ['payment_out', 'Refund', '#DC2626'],
  ['payment_in', 'Advance', '#2F80ED'], ['payment_in', 'Invoice payment', '#16A34A'], ['payment_in', 'Subscription', '#7C3AED'],
  ['task', 'Design', '#DB2777'], ['task', 'Development', '#2F80ED'], ['task', 'SEO', '#16A34A'], ['task', 'Content', '#F59E0B'],
  ['task', 'Testing', '#7C3AED'], ['task', 'Deployment', '#0B2A4A'],
  ['service', 'Websites', '#2F80ED'], ['service', 'Marketing', '#16A34A'], ['service', 'Automation', '#7C3AED'],
  ['client', 'Retail', '#2F80ED'], ['client', 'Manufacturing', '#0B2A4A'], ['client', 'Healthcare', '#16A34A'], ['client', 'Education', '#F59E0B'],
];

// [name, kind, market_price, price, category]
export const DEFAULT_SERVICES = [
  ['Basic Website Development with one-time SEO (5 pages)', 'one_time', 30000, 20000, 'Websites'],
  ['Website with Admin Dashboard', 'one_time', 80000, 55000, 'Websites'],
  ['Google Forms with Google Sheets', 'one_time', 8000, 4500, 'Automation'],
  ['Google Business Profile (GMB) setup', 'one_time', 6000, 3500, 'Marketing'],
  ['AI Search Optimisation (GEO)', 'one_time', 20000, 12000, 'Marketing'],
  ['Website SEO (per month)', 'monthly', 15000, 9000, 'Marketing'],
  ['GMB SEO (per month)', 'monthly', 10000, 6000, 'Marketing'],
];
