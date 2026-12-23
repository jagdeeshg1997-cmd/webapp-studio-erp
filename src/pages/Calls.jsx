// Tele-calling desk: today's call list for each person, quick call logging, and the team's numbers.
import { useMemo, useState } from 'react';
import { Phone, MessageCircle, PhoneCall, PhoneIncoming, AlarmClock, Sparkles, CalendarClock, Upload, Plus, Flame } from 'lucide-react';
import { useApp, useFetch, go } from '../lib/store.jsx';
import { cleanPhone, todayISO, addDays, longDate } from '../lib/format.js';
import { Button, Card, Loading, Empty, Tabs } from '../components/ui.jsx';
import { StageBadge, PriorityDot, CallLogModal, LeadDetail, followLabel, CHANNEL_ICONS } from '../components/Crm.jsx';
import LeadImport from '../components/LeadImport.jsx';
import { isOpen, boardStage, outcomeName, CHANNELS } from '../lib/crm.js';

const PRI = { hot: 0, warm: 1, cold: 2 };

export default function Calls() {
  const { user, lookups } = useApp();
  const { data, reload } = useFetch('/leads');
  const { data: stats, reload: reloadStats } = useFetch('/crm/stats');
  const [who, setWho] = useState(() => localStorage.getItem('ws.calls.who') || 'me');
  const [tab, setTab] = useState('now');
  const [logging, setLogging] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [importing, setImporting] = useState(false);
  const team = lookups?.users || [];
  const t = todayISO();
  const refresh = () => { reload(); reloadStats(); };
  const pickWho = (v) => { setWho(v); localStorage.setItem('ws.calls.who', v); };

  const mine = useMemo(() => (data || []).filter((l) => isOpen(l)
    && (who === 'all' || (who === 'me' ? l.owner_id === user.id : who === 'none' ? !l.owner_id : String(l.owner_id) === who))), [data, who, user.id]);

  const groups = useMemo(() => {
    const overdue = mine.filter((l) => l.follow_up_date && l.follow_up_date < t);
    const today = mine.filter((l) => l.follow_up_date === t);
    const fresh = mine.filter((l) => l.status === 'new' && !l.call_attempts && !overdue.includes(l) && !today.includes(l));
    const upcoming = mine.filter((l) => l.follow_up_date && l.follow_up_date > t && l.follow_up_date <= addDays(t, 7));
    return { overdue, today, fresh, upcoming };
  }, [mine, t]);

  if (!data) return <Loading />;
  const sortQ = (arr) => [...arr].sort((a, b) => (PRI[a.priority] ?? 1) - (PRI[b.priority] ?? 1)
    || String(a.follow_up_date || '').localeCompare(String(b.follow_up_date || '')) || String(a.follow_up_time || '99').localeCompare(String(b.follow_up_time || '99')));
  const lists = {
    now: [...sortQ(groups.overdue), ...sortQ(groups.today), ...sortQ(groups.fresh)],
    upcoming: [...groups.upcoming].sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date)),
    all: sortQ(mine),
  };
  const callsFor = (id) => (stats?.calls_today || []).filter((c) => who === 'all' || c.user_id === id);
  const targetId = who === 'me' ? user.id : Number(who);
  const callRows = who === 'all' ? (stats?.calls_today || []) : callsFor(targetId);
  const callsToday = callRows.reduce((a, c) => a + c.n, 0);
  const connected = callRows.reduce((a, c) => a + (c.connected || 0), 0);
  const openLead = (data || []).find((l) => l.id === openId);

  const tiles = [
    { k: 'Calls today', v: callsToday, s: `${connected} connected`, icon: PhoneCall, tone: '#2F80ED' },
    { k: 'Overdue', v: groups.overdue.length, s: 'missed follow-ups', icon: AlarmClock, tone: '#DC2626' },
    { k: 'Due today', v: groups.today.length, s: 'follow-ups', icon: CalendarClock, tone: '#F59E0B' },
    { k: 'New to call', v: groups.fresh.length, s: 'never called', icon: Sparkles, tone: '#16A34A' },
  ];

  return (
    <>
      <div className="page-head">
        <div><h1>Tele-calling</h1><p>{longDate(t)} · call, log the outcome, set the next follow-up</p></div>
        <div className="page-actions">
          <Button icon={Upload} onClick={() => setImporting(true)}>Import leads</Button>
          <Button variant="primary" icon={Plus} onClick={() => go('/leads?new=1')}>Add enquiry</Button>
        </div>
      </div>

      <div className="crm-toolbar">
        <select className="select" value={who} onChange={(e) => pickWho(e.target.value)} aria-label="Whose calls">
          <option value="me">My call list</option>
          <option value="all">Whole team</option>
          <option value="none">Not assigned</option>
          {team.filter((u) => u.id !== user.id).map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
        </select>
      </div>

      <div className="grid g4 mb16 call-tiles">
        {tiles.map((x) => (
          <Card key={x.k} className="stat" style={{ '--tone': x.tone }}>
            <div className="row small muted" style={{ gap: 6 }}><x.icon size={15} color={x.tone} />{x.k}</div>
            <div className="stat-value">{x.v}</div>
            <div className="tiny muted">{x.s}</div>
          </Card>
        ))}
      </div>

      <div className="calls-layout">
        <div>
          <Tabs value={tab} onChange={setTab} items={[
            { value: 'now', label: 'To call now', count: lists.now.length },
            { value: 'upcoming', label: 'Next 7 days', count: lists.upcoming.length },
            { value: 'all', label: 'All open', count: lists.all.length }]} />
          <div className="call-list mt16">
            {lists[tab].map((l) => <CallRow key={l.id} lead={l} t={t} onLog={() => setLogging(l)} onOpen={() => setOpenId(l.id)} />)}
            {lists[tab].length === 0 && (
              <Card><Empty icon={PhoneIncoming} title={tab === 'now' ? 'All caught up' : 'Nothing here'}>
                {who === 'me' ? 'No leads are assigned to you for this list. Leads come here when they are assigned to you, from the pipeline or automatically.' : 'No leads in this list.'}
              </Empty></Card>
            )}
          </div>
        </div>
        <Card title="Team today" sub="Calls logged since midnight" pad={false} className="team-today">
          <table className="tbl">
            <thead><tr><th>Person</th><th className="num">Calls</th><th className="num">Connected</th><th className="num">Due</th></tr></thead>
            <tbody>{(stats?.team || []).map((m) => {
              const c = (stats.calls_today || []).find((x) => x.user_id === m.id);
              return <tr key={m.id} className="click" onClick={() => pickWho(m.id === user.id ? 'me' : String(m.id))}><td>{m.name}</td><td className="num">{c?.n || 0}</td><td className="num">{c?.connected || 0}</td><td className={`num ${m.due ? 'overdue' : ''}`}>{m.due}</td></tr>;
            })}</tbody>
          </table>
        </Card>
      </div>

      {logging && <CallLogModal lead={logging} onClose={() => setLogging(null)} onDone={() => { setLogging(null); refresh(); }} />}
      {openLead && <LeadDetail lead={openLead} onClose={() => setOpenId(null)} onEdit={() => go(`/leads?open=${openLead.id}`)} onChanged={refresh} />}
      {importing && <LeadImport onClose={() => setImporting(false)} onDone={refresh} />}
    </>
  );
}

function CallRow({ lead, t, onLog, onOpen }) {
  const f = followLabel(lead);
  const CI = CHANNEL_ICONS[lead.channel];
  const tag = !lead.follow_up_date ? null : lead.follow_up_date < t ? 'Overdue' : lead.follow_up_date === t ? 'Today' : null;
  return (
    <div className={`call-row card prio-${lead.priority || 'warm'}`}>
      <div className="call-main" onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span className="strong">{lead.company || lead.name}</span>
          {lead.priority === 'hot' && <PriorityDot p="hot" />}
          <StageBadge status={boardStage(lead)} />
          {tag && <span className={`tag ${tag === 'Overdue' ? 'late' : 'today'}`}>{tag}</span>}
          {lead.status === 'new' && !lead.call_attempts && <span className="tag new">{lead.lead_type === 'prospect' ? 'To pitch' : 'Not called'}</span>}
        </div>
        <div className="small muted mt4">{[lead.company ? lead.name : null, lead.phone || lead.email, lead.city].filter(Boolean).join(' · ')}</div>
        {lead.service_interest && <div className="small mt4">{lead.service_interest}</div>}
        <div className="tiny muted mt4 row wrap" style={{ gap: 10 }}>
          {f && <span className={f.late ? 'overdue' : ''}>Follow-up {f.text}</span>}
          {lead.last_call_outcome && <span>Last: {outcomeName(lead.last_call_outcome)} · {lead.call_attempts} call{lead.call_attempts === 1 ? '' : 's'}</span>}
          {CI && <span className="row" style={{ gap: 3 }}><CI size={11} />{CHANNELS[lead.channel]}</span>}
          {lead.owner_name && <span>· {lead.owner_name}</span>}
        </div>
      </div>
      <div className="call-actions">
        {lead.phone && <a className="btn primary call-btn" href={`tel:${lead.phone}`} onClick={() => setTimeout(onLog, 600)}><Phone />Call</a>}
        {lead.phone && <a className="btn wa" href={`https://wa.me/${cleanPhone(lead.phone)}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle /></a>}
        <Button icon={PhoneCall} onClick={onLog}>Log</Button>
      </div>
    </div>
  );
}

export { Flame };
