import { InstallBanner, useInstall } from './components/InstallApp.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, CalendarDays, CalendarPlus, Users, Building2, FileText, ClipboardCheck, Receipt, FolderKanban, ListChecks, ArrowDownLeft, ArrowUpRight,
  Wallet, Repeat, Package, Settings as SettingsIcon, PhoneCall, MoreHorizontal, Search, Plus, Menu as MenuIcon, LogOut, KeyRound, Download, ChevronDown,
} from 'lucide-react';
import { api } from './lib/api.js';
import { AppProvider, useApp, useRoute, go } from './lib/store.jsx';
import { UiProvider, Button, Menu, Avatar, Loading, Modal, Field, useUi } from './components/ui.jsx';
import { AuthScreen } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Calendar from './pages/Calendar.jsx';
import { CommitmentsProvider, ReminderPopup, useCommitments } from './components/Commitments.jsx';
import { dropPush } from './lib/push.js';
import Leads from './pages/Leads.jsx';
import Calls from './pages/Calls.jsx';
import { Clients, ClientDetail } from './pages/Clients.jsx';
import { DocumentList, DocumentView } from './pages/Documents.jsx';
import DocumentEditor from './pages/DocumentEditor.jsx';
import { Projects, ProjectDetail } from './pages/Projects.jsx';
import Tasks from './pages/Tasks.jsx';
import { Payments, ReceiptView } from './pages/Payments.jsx';
import Expenses from './pages/Expenses.jsx';
import Subscriptions from './pages/Subscriptions.jsx';
import Services from './pages/Services.jsx';
import Settings from './pages/Settings.jsx';
import Portal from './pages/Portal.jsx';
import { PublicDocument, PublicReceipt } from './pages/Public.jsx';

const NAV = [
  { group: 'Overview', items: [{ to: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }, { to: 'calendar', label: 'Calendar', icon: CalendarDays }] },
  { group: 'Sales', items: [
    { to: 'leads', label: 'Leads & CRM', icon: Users },
    { to: 'calls', label: 'Tele-calling', icon: PhoneCall },
    { to: 'clients', label: 'Clients', icon: Building2 },
    { to: 'quotations', label: 'Quotations', icon: FileText },
    { to: 'sale-orders', label: 'Sale Orders', icon: ClipboardCheck },
    { to: 'invoices', label: 'Invoices', icon: Receipt },
  ] },
  { group: 'Work', items: [
    { to: 'projects', label: 'Projects', icon: FolderKanban },
    { to: 'tasks', label: 'Tasks & Timeline', icon: ListChecks },
  ] },
  { group: 'Money', items: [
    { to: 'payments-in', label: 'Payment In', icon: ArrowDownLeft },
    { to: 'payments-out', label: 'Payment Out', icon: ArrowUpRight },
    { to: 'expenses', label: 'Expenses', icon: Wallet },
    { to: 'subscriptions', label: 'Subscriptions', icon: Repeat },
  ] },
  { group: 'Setup', items: [
    { to: 'services', label: 'Services & Prices', icon: Package },
    { to: 'settings', label: 'Settings', icon: SettingsIcon },
  ] },
];

export default function App() {
  const path = window.location.pathname;
  if (path.startsWith('/share/d/')) return <UiProvider><PublicDocument token={path.split('/')[3]} /></UiProvider>;
  if (path.startsWith('/share/r/')) return <UiProvider><PublicReceipt token={path.split('/')[3]} /></UiProvider>;
  return <UiProvider><Root /></UiProvider>;
}

function Root() {
  const [state, setState] = useState(null);
  const load = () => api.get('/auth/state').then(setState).catch(() => setState({ error: true }));
  useEffect(() => {
    load();
    const h = () => load();
    window.addEventListener('ws:unauthorized', h);
    return () => window.removeEventListener('ws:unauthorized', h);
  }, []);
  if (!state) return <Loading />;
  if (state.error) return <div className="center-load"><div className="alert error">Could not reach the server. Please refresh.</div></div>;
  if (!state.user) return <AuthScreen needsSetup={state.needsSetup} onDone={load} />;
  const signOut = async () => { await dropPush().catch(() => {}); await api.post('/auth/logout'); window.location.hash = ''; load(); };
  if (state.user.role === 'client') return <Portal user={state.user} onSignOut={signOut} />;
  return (
    <AppProvider user={state.user} onSignOut={signOut}>
      <CommitmentsProvider><Shell /></CommitmentsProvider>
    </AppProvider>
  );
}

function Shell() {
  const { lookups, settings, user, onSignOut } = useApp();
  const { dueCount, late } = useCommitments();
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const [narrow, setNarrow] = useState(() => localStorage.getItem('ws.side.hidden') === '1');
  useEffect(() => localStorage.setItem('ws.side.hidden', narrow ? '1' : '0'), [narrow]);
  // Phones slide the menu over the page; on a computer the same button hides it to give the page more room.
  const toggleMenu = () => (window.matchMedia('(max-width: 900px)').matches ? setOpen(true) : setNarrow((n) => !n));
  const [scrolled, setScrolled] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const install = useInstall();
  const section = route.parts[0] || 'dashboard';

  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [route.path]);
  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 4);
    window.addEventListener('scroll', h);
    return () => window.removeEventListener('scroll', h);
  }, []);

  if (!lookups || !settings) return <Loading />;

  const activeFor = (to) => {
    if (to === section) return true;
    if (section === 'doc') return false;
    return false;
  };

  return (
    <div className={`shell ${narrow ? 'side-hidden' : ''}`}>
      <aside className={`side ${open ? 'open' : ''}`}>
        <a className="side-brand" href="#/dashboard"><img src="/logo-reverse.svg" alt="Webapp Studio" /></a>
        {NAV.map((g) => (
          <div className="side-group" key={g.group}>
            <div className="side-label">{g.group}</div>
            {g.items.map((it) => (
              <a key={it.to} href={`#/${it.to}`} className={`nav-item ${activeFor(it.to) ? 'active' : ''}`}>
                <it.icon />{it.label}{it.to === 'calendar' && dueCount > 0 && <span className={`nav-count ${late ? 'warn' : ''}`} title="Due today or overdue">{dueCount}</span>}
              </a>
            ))}
          </div>
        ))}
        <div className="side-foot">
          <Menu align="left" trigger={(t) => (
            <div className="me" onClick={t}>
              <Avatar name={user.name} tone="navy" />
              <div className="grow"><div className="ellipsis" style={{ fontWeight: 500, fontSize: 13.5 }}>{user.name}</div><small>{user.role}</small></div>
              <ChevronDown size={16} />
            </div>
          )}>
            {install.can && <button onClick={install.install}><Download />Install app</button>}
            <button onClick={() => setPwOpen(true)}><KeyRound />Change password</button>
            <hr />
            <button onClick={onSignOut}><LogOut />Sign out</button>
          </Menu>
        </div>
      </aside>
      <div className={`scrim ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <div className="main">
        <header className={`topbar ${scrolled ? 'scrolled' : ''}`}>
          <Button variant="ghost" icon={MenuIcon} className="menu-btn" onClick={toggleMenu} aria-label="Show or hide menu" title="Show or hide menu" />
          <GlobalSearch />
          <div className="grow" />
          <Menu trigger={(t) => <Button variant="primary" icon={Plus} onClick={t}>New</Button>}>
            <button onClick={() => go('/calendar?new=1')}><CalendarPlus />Commitment to a client</button>
            <button onClick={() => go('/leads?new=1')}><Users />Lead / enquiry</button>
            <button onClick={() => go('/calls')}><PhoneCall />Log a call</button>
            <button onClick={() => go('/doc/new?type=quotation')}><FileText />Quotation</button>
            <button onClick={() => go('/doc/new?type=sale_order')}><ClipboardCheck />Sale order</button>
            <button onClick={() => go('/doc/new?type=invoice')}><Receipt />Invoice</button>
            <hr />
            <button onClick={() => go('/payments-in?new=1')}><ArrowDownLeft />Payment in</button>
            <button onClick={() => go('/payments-out?new=1')}><ArrowUpRight />Payment out</button>
            <button onClick={() => go('/expenses?new=1')}><Wallet />Expense</button>
            <hr />
            <button onClick={() => go('/tasks?new=1')}><ListChecks />Task</button>
            <button onClick={() => go('/subscriptions?new=1')}><Repeat />Subscription</button>
          </Menu>
        </header>
        <main className="content" key={route.path}>
          {(route.parts[0] || 'dashboard') === 'dashboard' && <InstallBanner />}
          <Page route={route} />
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Main">
        {[{ to: 'dashboard', label: 'Home', icon: LayoutDashboard }, { to: 'calendar', label: 'Calendar', icon: CalendarDays }, { to: 'leads', label: 'Leads', icon: Users }, { to: 'calls', label: 'Calls', icon: PhoneCall },
          { to: 'invoices', label: 'Invoices', icon: Receipt }].map((it) => (
          <a key={it.to} href={`#/${it.to}`} className={section === it.to ? 'on' : ''}><span className="bn-ico"><it.icon />{it.to === 'calendar' && dueCount > 0 && <b className={`bn-count ${late ? 'warn' : ''}`}>{dueCount}</b>}</span><span>{it.label}</span></a>
        ))}
        <button type="button" className={open ? 'on' : ''} onClick={() => setOpen(true)}><MoreHorizontal /><span>More</span></button>
      </nav>
      <ReminderPopup onOpen={(c) => go(`/calendar?open=${c.id}`)} />
      {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} />}
      {install.helpModal}
    </div>
  );
}

function Page({ route }) {
  const [a, b, c] = route.parts;
  switch (a) {
    case undefined:
    case 'dashboard': return <Dashboard />;
    case 'calendar': return <Calendar query={route.query} />;
    case 'leads': return <Leads query={route.query} />;
    case 'calls': return <Calls />;
    case 'clients': return b ? <ClientDetail id={b} /> : <Clients query={route.query} />;
    case 'quotations': return <DocumentList type="quotation" />;
    case 'sale-orders': return <DocumentList type="sale_order" />;
    case 'invoices': return <DocumentList type="invoice" query={route.query} />;
    case 'doc':
      if (b === 'new') return <DocumentEditor query={route.query} />;
      return c === 'edit' ? <DocumentEditor id={b} /> : <DocumentView id={b} />;
    case 'projects': return b ? <ProjectDetail id={b} /> : <Projects query={route.query} />;
    case 'tasks': return <Tasks query={route.query} />;
    case 'payments-in': return <Payments direction="in" query={route.query} />;
    case 'payments-out': return <Payments direction="out" query={route.query} />;
    case 'receipt': return <ReceiptView id={b} />;
    case 'expenses': return <Expenses query={route.query} />;
    case 'subscriptions': return <Subscriptions query={route.query} />;
    case 'services': return <Services />;
    case 'settings': return <Settings tab={b} />;
    default: return <Dashboard />;
  }
}

function GlobalSearch() {
  const { lookups } = useApp();
  const [q, setQ] = useState('');
  const [docs, setDocs] = useState(null);
  const [focus, setFocus] = useState(false);
  const [idx, setIdx] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); ref.current?.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const onFocus = () => {
    setFocus(true);
    if (!docs) api.get('/documents').then(setDocs).catch(() => setDocs([]));
  };
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const out = [];
    lookups.clients.filter((c) => `${c.name} ${c.contact_person || ''} ${c.phone || ''}`.toLowerCase().includes(s)).slice(0, 5)
      .forEach((c) => out.push({ label: c.name, sub: 'Client', to: `/clients/${c.id}`, icon: Building2 }));
    lookups.projects.filter((p) => p.name.toLowerCase().includes(s)).slice(0, 4)
      .forEach((p) => out.push({ label: p.name, sub: 'Project', to: `/projects/${p.id}`, icon: FolderKanban }));
    (docs || []).filter((d) => `${d.number} ${d.client_name || ''}`.toLowerCase().includes(s)).slice(0, 6)
      .forEach((d) => out.push({ label: `${d.number} · ${d.client_name || ''}`, sub: d.type.replace('_', ' '), to: `/doc/${d.id}`, icon: FileText }));
    NAV.flatMap((g) => g.items).filter((i) => i.label.toLowerCase().includes(s))
      .forEach((i) => out.push({ label: i.label, sub: 'Page', to: `/${i.to}`, icon: i.icon }));
    return out;
  }, [q, lookups, docs]);
  const pick = (h) => { go(h.to); setQ(''); ref.current?.blur(); };
  return (
    <div className="search">
      <Search />
      <input ref={ref} value={q} placeholder="Search clients, projects, documents…  (Ctrl K)" onFocus={onFocus}
        onBlur={() => setTimeout(() => setFocus(false), 150)} onChange={(e) => { setQ(e.target.value); setIdx(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, hits.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
          if (e.key === 'Enter' && hits[idx]) pick(hits[idx]);
        }} aria-label="Search" />
      {focus && q && (
        <div className="search-results">
          {hits.length === 0 && <div className="muted small" style={{ padding: 10 }}>No matches for “{q}”</div>}
          {hits.map((h, i) => (
            <div key={h.to + i} className={`search-hit ${i === idx ? 'on' : ''}`} onMouseDown={() => pick(h)}>
              <h.icon size={16} color="#5B636B" /><span className="ellipsis">{h.label}</span><small style={{ textTransform: 'capitalize' }}>{h.sub}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ChangePassword({ onClose }) {
  const { toast } = useUi();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [err, setErr] = useState('');
  const save = async () => {
    try { await api.post('/auth/password', { current, next }); toast('Password changed'); onClose(); } catch (e) { setErr(e.message); }
  };
  return (
    <Modal title="Change password" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <Field label="Current password"><input className="input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password" hint="At least 8 characters."><input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
