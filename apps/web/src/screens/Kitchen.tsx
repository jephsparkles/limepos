import { useEffect, useState } from 'react';
import type { Order, Session } from '@limepos/shared';
import { api } from '../lib/api';

const COLS: { status: Order['status']; title: string; action?: { to: string; label: string } }[] = [
  { status: 'new', title: 'New', action: { to: 'in_progress', label: 'Start cooking' } },
  { status: 'in_progress', title: 'In progress', action: { to: 'ready', label: 'Mark ready' } },
  { status: 'ready', title: 'Ready', action: { to: 'served', label: 'Mark served' } },
];
const mins = (iso?: string) => iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000)) : 0;

export function Kitchen({ me: _me }: { me: Session }) {
  const [orders, setOrders] = useState<Order[]>([]); const [err, setErr] = useState('');
  const load = () => api.orders().then(o => { setOrders(o.filter(x => x.kind === 'table')); setErr(''); }).catch(() => setErr('Cannot reach the server. Showing the last known orders.'));
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, []);
  const move = async (id: string, to: string) => { try { await api.setStatus(id, to); } catch { setErr('Could not update that order. Try again.'); } load(); };

  return (
    <div className="kds"><div className="layout">
      {err && <div role="alert" style={{ flex: '1 1 100%', color: '#FFD166' }}>{err}</div>}
      {COLS.map(c => { const list = orders.filter(o => o.status === c.status); return (
        <section key={c.status} style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }} aria-label={c.title}>
          <h2 className="display" style={{ margin: 0 }}>{c.title} <span className="mono">· {list.length}</span></h2>
          {list.map(o => { const late = c.status !== 'ready' && mins(o.sentAt) >= 30; return (
            <article key={o.id} className={`card ${c.status === 'ready' ? 'pulse' : ''}`} style={{ borderColor: late ? '#FF6B35' : c.status === 'ready' ? '#A8C638' : undefined }}>
              <div className="row"><span className="display" style={{ fontSize: 24 }}>{o.table}</span><span>{o.attendantName}</span><span className="mono" style={{ color: late ? '#FF8A5C' : '#B9C2A0' }}>{mins(o.sentAt)} min</span></div>
              {late && <div style={{ background: '#FF6B35', color: '#1A1F0E', fontWeight: 700, padding: '6px 10px', borderRadius: 8, margin: '8px 0' }}>Delayed · over the 30 minute limit</div>}
              <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0', display: 'grid', gap: 6 }}>{o.items.map((i, k) => <li key={k}><span className="mono" style={{ color: '#A8C638' }}>{i.qty}× </span><b>{i.name}</b>{i.note && <div style={{ color: '#FFD166', fontSize: 13 }}>{i.note}</div>}</li>)}</ul>
              {c.action && <button className="btn" style={{ width: '100%' }} onClick={() => move(o.id, c.action!.to)}>{c.action.label}</button>}
            </article>); })}
        </section>); })}
    </div></div>
  );
}
