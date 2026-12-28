import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@limepos/shared';
import { can, modulesFor } from '@limepos/shared';
import { signOut, onAuthStateChanged } from 'firebase/auth';
import { api, mockSession, setToken, setTokenProvider, sync, type BizInfo } from './lib/api';
import { auth, firebaseEnabled, signupState } from './lib/firebase';
import { sessionFromClaims } from './lib/session';
import { defaultTab, tabsFor, type Tab } from './lib/tabs';
import { Login } from './screens/Login';
import { pending, rejectedList, dismissRejected, type Rejected } from './lib/outbox';
import { describeError, errText } from './lib/errors';
import { cachedName } from './lib/catalogue';
import { Counter } from './screens/Counter';
import { Kitchen } from './screens/Kitchen';
import { Dashboard } from './screens/Dashboard';
import { Products } from './screens/Products';
import { Customers } from './screens/Customers';
import { Staff } from './screens/Staff';
import { Setup } from './screens/Setup';
import { Documents } from './screens/Documents';
import { Settings } from './screens/Settings';
import { Profile } from './screens/Profile';
import { UserMenu } from './screens/UserMenu';
import { Facilities, Help } from './screens/Info';
import { Reports } from './screens/Reports';
import { StockReportScreen } from './screens/StockReport';
import { SideBrand } from './components/Brand';
import { injectBrand } from './lib/brand';
import { Icon } from './components/Icon';
import { GlobalSearch, Bell } from './components/TopBar';
import { groupOf, navFor } from './lib/nav';
import { Platform } from './screens/Platform';
import { SideNotice } from './components/SideNotice';
import { Jobs } from './screens/Jobs';
import { Purchasing } from './screens/Purchasing';
import { Accounting } from './screens/Accounting';

const BIZ_CACHE = 'limepos.business.v1';
const readBiz = (id: string): BizInfo | null => { try { const b = JSON.parse(localStorage.getItem(BIZ_CACHE) ?? 'null') as BizInfo | null; return b?.business.id === id ? b : null; } catch { return null; } };

const DEMO: Session[] = [
  { uid: 'k1', name: 'Kofi Asante', role: 'attendant', businessId: 'sweetmango' },
  { uid: 'a1', name: 'Ama Boateng', role: 'attendant', businessId: 'sweetmango' },
  { uid: 'c1', name: 'Chef Yaw', role: 'kitchen', businessId: 'sweetmango' },
  { uid: 'm1', name: 'Mary Owusu', role: 'manager', businessId: 'sweetmango' },
  { uid: 'o2', name: 'Efua Owner', role: 'owner', businessId: 'tilehub' },
  { uid: 'a2', name: 'Kwesi Sales', role: 'attendant', businessId: 'tilehub' },
];

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => { const u = () => setOn(true), d = () => setOn(false); addEventListener('online', u); addEventListener('offline', d); return () => { removeEventListener('online', u); removeEventListener('offline', d); }; }, []);
  return on;
}

export function App() {
  const [meRaw, setMe] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>('counter');
  const [menuOpen, setMenuOpen] = useState(() => { try { const v = localStorage.getItem('limepos.menu'); return v ? v === '1' : !matchMedia('(max-width:720px)').matches; } catch { return true; } });
  const toggleMenu = () => setMenuOpen(o => { try { localStorage.setItem('limepos.menu', o ? '0' : '1'); } catch { /* optional */ } return !o; });
  const [jobDraft, setJobDraft] = useState<import('@limepos/shared').Doc | null>(null);
  const [biz, setBiz] = useState<BizInfo | 'missing' | null>(null); const [bizErr, setBizErr] = useState('');
  const [queued, setQueued] = useState(pending());
  const [rejected, setRejected] = useState<Rejected[]>(rejectedList());
  const refresh = () => { setQueued(pending()); setRejected(rejectedList()); };
  const grantsKey = biz && biz !== 'missing' ? JSON.stringify(biz.grants ?? []) : '';
  const [platform, setPlatform] = useState(false);
  const me = useMemo<Session | null>(() => (meRaw ? { ...meRaw, grants: grantsKey ? JSON.parse(grantsKey) : undefined, platform } : null), [meRaw, grantsKey, platform]);
  const online = useOnline();
  const brandColor = biz && biz !== 'missing' ? biz.business.brandColor : undefined;
  useEffect(() => { injectBrand(brandColor); }, [brandColor, tab]);   // re-applied on every screen change so an unsaved preview in Settings never sticks

  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [noAccess, setNoAccess] = useState<string | null>(null);
  const signIn = (s: Session) => { setToken(mockSession(s)); setBiz(null); setMe(s); };   // demo mode: token must exist before the first screen fetches
  const logOut = () => { if (auth) signOut(auth); else setMe(null); };

  // Firebase mode: role and business come from the account's custom claims (set by scripts/set-claims.mjs).
  const [recheck, setRecheck] = useState(0);
  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, async u => {
      if (!u) { setMe(null); setNoAccess(null); setAuthReady(true); return; }
      setTokenProvider(() => u.getIdToken());
      if (signupState.inFlight) { setAuthReady(true); return; }   // brand-new owner: the business is being created, claims arrive in a moment
      const s = sessionFromClaims(u, (await u.getIdTokenResult(true)).claims);   // true = fetch fresh claims
      if (s) { setBiz(null); setMe(s); setNoAccess(null); } else { setMe(null); setNoAccess(u.email ?? 'your account'); }
      setAuthReady(true);
    });
  }, [recheck]);
  // Which screens a business gets depends on its type, so load that first. Cached copy keeps the till working offline.
  const [bizTry, setBizTry] = useState(0);
  useEffect(() => { if (!meRaw) { setPlatform(false); return; } let live = true; api.platformMe().then(x => live && setPlatform(x.admin)).catch(() => live && setPlatform(false)); return () => { live = false; }; }, [meRaw?.uid]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!me) return; let live = true; setBizErr('');
    api.business().then(b => { if (!live) return; try { localStorage.setItem(BIZ_CACHE, JSON.stringify(b)); } catch { /* optional */ } setBiz(b); })
      .catch(e => { if (!live) return; if ((e as { body?: { error?: string } }).body?.error === 'business_not_set_up') { setBiz('missing'); return; }
        const c = readBiz(me.businessId); if (c) setBiz(c); else setBizErr(errText(e)); });
    return () => { live = false; };
  }, [me, bizTry]);
  const modules = biz && biz !== 'missing' ? biz.modules : modulesFor('shop');
  const bizId = biz && biz !== 'missing' ? biz.business.id : null;   // only reset the tab when a business first loads, not when its settings are saved
  useEffect(() => { if (me && biz && biz !== 'missing') setTab(defaultTab(me.role, biz.modules, me.grants)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [me, bizId]);
  useEffect(() => {
    if (!me) return;
    const tick = async () => { if (navigator.onLine) await sync(); refresh(); };
    tick(); const t = setInterval(tick, 5000); return () => clearInterval(t);
  }, [me, online]);

  if (!authReady) return <main style={{ padding: 20 }} role="status">Loading…</main>;
  if (!me && firebaseEnabled) return <Login noAccess={noAccess} onRecheck={() => setRecheck(n => n + 1)} onSignOut={logOut} />;
  if (!me) return (
    <main style={{ maxWidth: 420, margin: '10vh auto', padding: 20 }}>
      <h1 className="display" style={{ fontSize: 28 }}>Lime POS</h1>
      <p style={{ color: 'var(--muted)' }}>Demo sign-in for local development only. Set the VITE_FIREBASE_* values to use real accounts.</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {DEMO.map(s => <button key={s.uid} className="btn ghost" onClick={() => signIn(s)}>{s.name} · {s.role}</button>)}
      </div>
    </main>
  );
  if (bizErr) return (
    <main style={{ maxWidth: 460, margin: '10vh auto', padding: 20, display: 'grid', gap: 12 }}>
      <h1 className="display" style={{ fontSize: 24, margin: 0 }}>Can't reach your business</h1>
      <p role="alert">{bizErr}</p>
      <button className="btn" onClick={() => setBizTry(n => n + 1)}>Try again</button><button className="btn ghost" onClick={logOut}>Sign out</button>
    </main>);
  if (!biz) return <main style={{ padding: 20 }} role="status">Loading your business…</main>;
  if (biz === 'missing') return me.role === 'owner' ? <Setup onDone={b => { setBiz(b); }} /> : (
    <main style={{ maxWidth: 460, margin: '10vh auto', padding: 20, display: 'grid', gap: 12 }}>
      <h1 className="display" style={{ fontSize: 24, margin: 0 }}>Almost ready</h1>
      <p role="status">Your owner has not finished setting up the business yet. Ask them to sign in and complete setup, then check again.</p>
      <button className="btn" onClick={() => setBizTry(n => n + 1)}>Check again</button><button className="btn ghost" onClick={logOut}>Sign out</button>
    </main>);
  const tabs = tabsFor(me.role, modules, me.grants, me.platform);
  const canSell = tabs.some(t => t.id === 'counter');
  const groups = navFor(me.role, modules, me.grants, me.platform); const activeGroup = groupOf(tab) ? groups.find(g => g.id === groupOf(tab)!.id) : undefined;
  return (
    <div className={`shell${menuOpen ? ' menu-open' : ''}`}>
      <div className="body">
      <aside id="sidenav" className="sidenav" hidden={!menuOpen}>
        <div className="side-logo"><SideBrand name={biz.business.name} logo={biz.business.logo} /></div>
        <nav aria-label="Main" className="sidelist">
          {groups.map(g => { const on = activeGroup?.id === g.id; return <button key={g.id} className="navitem" aria-current={on ? 'page' : undefined} onClick={() => { setTab(g.tabs[0].id); if (matchMedia('(max-width:720px)').matches && g.tabs.length === 1) setMenuOpen(false); }}><Icon name={g.icon} size={22} /><span>{g.label}</span>{g.soon && <small className="soon-tag">soon</small>}</button>; })}
        </nav>
        <SideNotice />
      </aside>
        {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
        <div className="content">
      <header className="bar">
        <button className="iconbtn menu-btn" aria-label={menuOpen ? 'Hide menu' : 'Show menu'} aria-expanded={menuOpen} aria-controls="sidenav" onClick={toggleMenu}>{menuOpen ? '✕' : '☰'}</button>
        <GlobalSearch me={me} modules={modules} go={setTab} />
        <span className="bizname">{biz.business.name}</span>
        <span style={{ flexGrow: 1 }} />
        {canSell && <button className="sellbtn" aria-current={tab === 'counter' ? 'page' : undefined} onClick={() => setTab('counter')}><span aria-hidden="true">🛒</span>Sell</button>}
        {can(me.role, 'report:view') && <Bell modules={modules} go={setTab} />}
        <UserMenu me={me} business={biz.business.name} onProfile={() => setTab('profile')} onSignOut={logOut} />
      </header>
      {activeGroup && activeGroup.tabs.length > 1 && <nav className="subnav" aria-label="Section">{activeGroup.tabs.map(t => <button key={t.id} className="pill" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>)}</nav>}
      <div className={`banner ${online ? 'on' : 'off'}`} role="status">
        {online ? (queued ? `Syncing ${queued} saved item${queued > 1 ? 's' : ''}…` : 'Online') : `Offline. Sales are saved on this device${queued ? ` (${queued} waiting to sync)` : ''}.`}
      </div>
      {rejected.length > 0 && (
        <section className="attn" role="alert" aria-label="Sales that need attention">
          <b>{rejected.length} saved item{rejected.length > 1 ? 's' : ''} could not be sent. Check these by hand: the customer may already have paid.</b>
          <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
            {rejected.map(r => {
              const items = ((r.job.body as { items?: { productId: string; qty: number }[] }).items ?? []).map(i => `${i.qty}× ${cachedName(i.productId)}`).join(', ');
              return <li key={r.job.id}><span>{r.job.path === '/orders' ? `Order: ${items || 'items unknown'}` : 'Payment for an order'} · {new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · {describeError(r.status, r.body, cachedName)}</span><button className="btn ghost small" onClick={() => { dismissRejected(r.job.id); refresh(); }}>Dismiss</button></li>;
            })}
          </ul>
        </section>
      )}
      {tab === 'counter' && can(me.role, 'order:create') && <Counter me={me} modules={modules} business={biz.business} onChange={refresh} />}
      {tab === 'kitchen' && modules.includes('kitchen') && <Kitchen me={me} />}
      {tab === 'products' && <Products modules={modules} />}
      {tab === 'customers' && <Customers me={me} />}
      {tab === 'documents' && <Documents me={me} biz={biz.business} onSchedule={modules.includes('jobs') && me.role !== 'attendant' ? d => { setJobDraft(d); setTab('jobs'); } : undefined} />}
      {tab === 'settings' && me.role === 'owner' && <Settings biz={biz.business} onSaved={b => { try { localStorage.setItem(BIZ_CACHE, JSON.stringify(b)); } catch { /* optional */ } setBiz(b); }} />}
      {tab === 'jobs' && <Jobs me={me} draft={jobDraft} onDraftUsed={() => setJobDraft(null)} />}
      {tab === 'purchasing' && <Purchasing me={me} modules={modules} />}
      {tab === 'accounting' && <Accounting me={me} />}
      {tab === 'staff' && <Staff me={me} modules={modules} />}
      {tab === 'stockreport' && can(me.role, 'report:view') && <StockReportScreen modules={modules} go={setTab} />}
      {tab === 'reports' && can(me.role, 'report:view') && <Reports me={me} modules={modules} go={setTab} />}
      {tab === 'facilities' && <Facilities />}
      {tab === 'platform' && me.platform && <Platform />}
      {tab === 'help' && <Help me={me} go={setTab} />}
      {tab === 'profile' && <Profile me={me} business={biz.business.name} onRenamed={n => setMe({ ...me, name: n })} />}
      {tab === 'dashboard' && can(me.role, 'report:view') && <Dashboard me={me} modules={modules} go={setTab} />}
        </div>
      </div>
    </div>
  );
}
