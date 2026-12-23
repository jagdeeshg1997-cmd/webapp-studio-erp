// Lead pipeline definitions shared by the Leads board, the tele-calling desk and the dashboard.
export const STAGES = [
  { id: 'prospect', name: 'New lead (to pitch)', hint: 'Businesses we found and plan to pitch. Call to introduce Webapp Studio.', color: '#64748B' },
  { id: 'new', name: 'New enquiry', hint: 'Just came in. Call within a working day.', color: '#2F80ED' },
  { id: 'contacted', name: 'Contacted', hint: 'First call done, need understood.', color: '#6366F1' },
  { id: 'discovery', name: 'Discovery call', hint: 'Detailed requirement call booked or done.', color: '#7C3AED' },
  { id: 'qualified', name: 'Qualified', hint: 'Real need, budget and decision maker confirmed.', color: '#0891B2' },
  { id: 'demo', name: 'Demo', hint: 'Product demo or sample work shown.', color: '#0EA5E9' },
  { id: 'proposal', name: 'Proposal sent', hint: 'Quotation shared. Moves here automatically when you send one.', color: '#F59E0B' },
  { id: 'concept', name: 'Concept & design', hint: 'Mock-ups, concept or scope being reviewed.', color: '#DB2777' },
  { id: 'negotiation', name: 'Negotiation', hint: 'Final price, terms and timeline being agreed.', color: '#EA580C' },
  { id: 'won', name: 'Won', hint: 'Converted. Marked automatically by a sale order or invoice.', color: '#16A34A' },
  { id: 'lost', name: 'Lost', hint: 'Closed without a deal. Keep the reason.', color: '#DC2626' },
];
export const STAGE_IDS = STAGES.map((s) => s.id);
export const OPEN_STAGES = STAGE_IDS.filter((s) => s !== 'won' && s !== 'lost');
export const stageOf = (id) => STAGES.find((s) => s.id === id) || STAGES[0];
export const isOpen = (l) => l.status !== 'won' && l.status !== 'lost';
// Where a lead sits on the board: a not-yet-contacted prospect is in "New lead (to pitch)", otherwise its stage.
export const boardStage = (l) => (l.status === 'new' && l.lead_type === 'prospect' ? 'prospect' : l.status);
export const LEAD_TYPES = [
  { id: 'enquiry', name: 'Enquiry', hint: 'They contacted us' },
  { id: 'prospect', name: 'New lead (to pitch)', hint: 'We found them and will pitch' },
];

export const OUTCOMES = [
  { id: 'interested', name: 'Interested', group: 'Connected', tone: 'green' },
  { id: 'meeting', name: 'Meeting / demo booked', group: 'Connected', tone: 'green' },
  { id: 'callback', name: 'Call back later', group: 'Connected', tone: 'blue' },
  { id: 'no_answer', name: 'No answer / busy', group: 'Not connected', tone: 'amber' },
  { id: 'unreachable', name: 'Switched off / unreachable', group: 'Not connected', tone: 'amber' },
  { id: 'not_interested', name: 'Not interested', group: 'Closed', tone: 'red' },
  { id: 'wrong_number', name: 'Wrong number', group: 'Closed', tone: 'red' },
];
export const outcomeName = (id) => OUTCOMES.find((o) => o.id === id)?.name || '';

export const PRIORITIES = [
  { id: 'hot', name: 'Hot', color: '#DC2626' },
  { id: 'warm', name: 'Warm', color: '#F59E0B' },
  { id: 'cold', name: 'Cold', color: '#2F80ED' },
];

export const LOST_REASONS = ['Price too high', 'Chose another vendor', 'No budget now', 'Not responding', 'Not a fit for us', 'Just enquiring', 'Duplicate', 'Other'];

export const CHANNELS = { manual: 'Manual', website: 'Website form', sheet: 'Google Sheet', import: 'Spreadsheet', api: 'Lead API' };
