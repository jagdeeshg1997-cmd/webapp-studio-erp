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
  backup: { keep: 30 },
  crm: {
    // Websites allowed to send enquiries straight into the ERP (one per line or comma separated).
    website_origins: 'https://webappstudio.in, https://www.webappstudio.in',
    // Who new website / sheet / API leads go to: '' (nobody), 'round_robin', or a user id.
    assign: 'round_robin',
    assign_pool: [],
    // A Google Sheet shared as "Anyone with the link can view". New rows are pulled in every hour.
    sheet_url: '',
    sheet_auto: true,
    call_script: 'Hello, am I speaking with {name}? This is {me} from Webapp Studio, Hosur.\n\nYou had enquired about {interest}. Is this a good time to talk for two minutes?\n\n1. What does your business do today, and how do you manage it now?\n2. What is the biggest problem you want the website or app to solve?\n3. Who will use it, and roughly when do you want to go live?\n4. Do you have a budget range in mind?\n\nNext step: book a 30-minute discovery call or a demo, and confirm their WhatsApp number to send our profile.',
  },
  portal: { enabled: true, show_tasks: true, show_documents: true },
  email: { from_name: 'Webapp Studio', from_address: 'billing@webappstudio.in', reply_to: 'jagi@webappstudio.in' },
  share: {
    // Lines whose {placeholders} are empty are left out automatically.
    wa_invoice: 'Hello {client} 🙏\n\nGreetings from Webapp Studio! Please find attached your invoice *{number}*.\n\n🧾 Amount: *₹{total}*\n💰 Balance due: *₹{balance}*\n📅 Due date: {due_date}\n💳 {payment_details}\n\nThank you for choosing Webapp Studio. For any questions, just reply here or call {phone}.\n\nRegards,\n{owner}\nWebapp Studio',
    wa_quotation: 'Hello {client} 🙏\n\nThank you for your interest in Webapp Studio! Please find attached our quotation *{number}*{title_part}.\n\n💼 Quoted amount: *₹{total}*\n📅 Valid until: {valid_until}\n\nHappy to walk you through it. Just reply here or call {phone}.\n\nRegards,\n{owner}\nWebapp Studio',
    wa_sale_order: 'Hello {client} 🙏\n\nThank you for confirming your order with Webapp Studio! Please find attached sale order *{number}*.\n\n💼 Order value: *₹{total}*\n📅 Delivery by: {delivery}\n\nWe will keep you posted on progress. For any questions, reply here or call {phone}.\n\nRegards,\n{owner}\nWebapp Studio',
    wa_receipt: 'Hello {client} 🙏\n\nThank you! We have received your payment of *₹{total}*{against_part}. Your receipt *{number}* is attached.\n\nRegards,\n{owner}\nWebapp Studio',
    email_subject: '{doc} {number} from Webapp Studio',
    email_body: 'Dear {client},\n\nGreetings from Webapp Studio. Please find attached {doc} {number}.\n\nAmount: ₹{total}\nBalance due: ₹{balance}\nDue date: {due_date}\nValid until: {valid_until}\n{payment_details}\n\nIf you have any questions, simply reply to this email or call {phone}.\n\nWarm regards,\n{owner}\nWebapp Studio\n{phone} · {website}',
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
