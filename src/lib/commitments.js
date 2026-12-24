import { MonitorPlay, Users, PhoneCall, FileText, PackageCheck, Wallet, Handshake } from 'lucide-react';

export const KINDS = [
  { id: 'demo', name: 'Demo', color: '#7C3AED', icon: MonitorPlay },
  { id: 'meeting', name: 'Meeting', color: '#2F80ED', icon: Users },
  { id: 'call', name: 'Call back', color: '#0891B2', icon: PhoneCall },
  { id: 'quotation', name: 'Send quotation', color: '#D97706', icon: FileText },
  { id: 'delivery', name: 'Delivery', color: '#16A34A', icon: PackageCheck },
  { id: 'payment', name: 'Payment', color: '#DB2777', icon: Wallet },
  { id: 'other', name: 'Other', color: '#64748B', icon: Handshake },
];
export const kindOf = (id) => KINDS.find((k) => k.id === id) || KINDS[KINDS.length - 1];

export const REMIND = [[0, 'At the time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [180, '3 hours before'], [1440, '1 day before']];

export const time12 = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const byTime = (a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');
