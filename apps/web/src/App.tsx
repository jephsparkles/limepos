import { useEffect, useState } from 'react';
import type { Role, Session } from '@limepos/shared';
import { can } from '@limepos/shared';
import { mockSession, setToken, sync } from './lib/api';
import { pending, rejectedList, dismissRejected, type Rejected } from './lib/outbox';
import { describeError } from './lib/errors';
import { cachedName } from './lib/catalogue';
import { Counter } from './screens/Counter';
import { Kitchen } from './screens/Kitchen';
import { Dashboard } from './screens/Dashboard';

const DEMO: Session[] = [
  { uid: 'k1', name: 'Kofi Asante', role: 'attendant', businessId: 'sweetmango' },
  { uid: 'a1', name: 'Ama Boateng', role: 'attendant', businessId: 'sweetmango' },
  { uid: 'c1', name: 'Chef Yaw', role: 'kitchen', businessId: 'sweetmango' },
  { uid: 'm1', name: 'Mary Owusu', role: 'manager', businessId: 'sweetmango' },
];
type Tab = 'counter' | 'kitchen' | 'dashboard';
const TABS: { id: Tab; label: string; roles: Role[] }[] = [
  { id: 'counter', label: 'Sell', roles: ['owner', 'manager', 'attendant'] },
  { id: 'kitchen', label: 'Kitchen', roles: ['owner', 'manager', 'attendant', 'kitchen'] },
  { id: 'dashboard', label: 'Dashboard', roles: ['owner', 'manager'] },
];

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => { const u = () => setOn(true), d = () => setOn(false); addEventListener('online', u); addEventListener('offline', d); return () => { removeEventListener('online', u); removeEventListener('offline', d); }; }, []);
  return on;
}

export function App() {
  const [me, setMe] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>('counter');
  const [queued, setQueued] = useState(pending());
  const [rejected, setRejected] = useState<Rejected[]>(rejectedList());
  const refresh = () => { setQueued(pending()); setRejected(rejectedList()); };
  const online = useOnline();

  const signIn = (s: Session) => { setToken(mockSession(s)); setMe(s); };   // token must exist before the first screen fetches
  useEffect(() => {
    if (!me) return;
    const tick = async () => { if (navigator.onLine) await sync(); refresh(); };
    tick(); const t = setInterval(tick, 5000); return () => clearInterval(t);
  }, [me, online]);

  if (!me) return (
    <main style={{ maxWidth: 420, margin: '10vh auto', padding: 20 }}>
      <h1 className="display" style={{ fontSize: 28 }}>Lime POS</h1>
      <p style={{ color: 'var(--muted)' }}>Demo sign-in for Sweet Mango Cafe. Production uses Firebase Auth.</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {DEMO.map(s => <button key={s.uid} className="btn ghost" onClick={() => { signIn(s); setTab(TABS.find(t => t.roles.includes(s.role))!.id === 'counter' ? 'counter' : s.role === 'kitchen' ? 'kitchen' : 'dashboard'); }}>{s.name} · {s.role}</button>)}
      </div>
    </main>
  );
  const tabs = TABS.filter(t => t.roles.includes(me.role));
  return (
    <>
      <header className="bar">
        <span className="display" style={{ fontSize: 18, color: 'var(--lime)' }}>LIME <span style={{ color: '#fff' }}>POS</span></span>
        <nav aria-label="Main">{tabs.map(t => <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>{t.label}</button>)}</nav>
        <span style={{ flexGrow: 1 }} />
        <span style={{ fontSize: 13 }}>{me.name}</span>
        <button className="tab" onClick={() => setMe(null)}>Sign out</button>
      </header>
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
      {tab === 'counter' && can(me.role, 'order:create') && <Counter me={me} onChange={refresh} />}
      {tab === 'kitchen' && <Kitchen me={me} />}
      {tab === 'dashboard' && can(me.role, 'report:view') && <Dashboard />}
    </>
  );
}
