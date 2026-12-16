import { useEffect, useState } from 'react';
import { fmtGHS, type Order } from '@limepos/shared';
import { api, type AttendantRow } from '../lib/api';

export function Dashboard() {
  const [rows, setRows] = useState<AttendantRow[]>([]); const [delays, setDelays] = useState<Order[]>([]); const [orders, setOrders] = useState<Order[]>([]); const [err, setErr] = useState('');
  useEffect(() => { const load = () => Promise.all([api.attendantReport(), api.delays(), api.orders()]).then(([a, d, o]) => { setRows(a); setDelays(d); setOrders(o); setErr(''); }).catch(() => setErr('Cannot reach the server.')); load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, []);
  const sales = orders.filter(o => o.status !== 'void').reduce((s, o) => s + o.total, 0);
  const flag = (r: AttendantRow) => r.issueRate >= 0.1 ? 'Issues high' : r.editsPerOrder >= 2 ? 'Edits high' : 'On track';
  return (
    <main style={{ padding: 20, display: 'grid', gap: 20, maxWidth: 1100 }}>
      {err && <div role="alert" style={{ color: 'var(--accent-text)' }}>{err}</div>}
      <section className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }} aria-label="Key figures">
        <div><div style={{ color: 'var(--muted)' }}>Sales</div><div className="mono" style={{ fontSize: 30 }}>{fmtGHS(sales)}</div></div>
        <div><div style={{ color: 'var(--muted)' }}>Orders</div><div className="mono" style={{ fontSize: 30 }}>{orders.filter(o => o.status !== 'void').length}</div></div>
        <div><div style={{ color: 'var(--muted)' }}>Delayed table orders</div><div className="mono" style={{ fontSize: 30, color: delays.length ? 'var(--accent-text)' : undefined }}>{delays.length}</div></div>
      </section>
      <section className="card"><h2 className="display" style={{ marginTop: 0 }}>Attendant performance</h2>
        <div style={{ overflowX: 'auto' }}><table style={{ minWidth: 640 }}>
          <thead><tr><th>Attendant</th><th>Orders</th><th>Revenue</th><th>Avg ticket</th><th>Table cycle</th><th>Edits / order</th><th>Issue rate</th><th>Status</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.attendantId}><td><b>{r.name}</b></td><td className="mono">{r.orders}</td><td className="mono">{fmtGHS(r.revenue)}</td><td className="mono">{fmtGHS(r.avgTicket)}</td><td className="mono">{r.avgCycleMinutes ?? '–'}{r.avgCycleMinutes != null && ' min'}</td><td className="mono">{r.editsPerOrder}</td><td className="mono">{Math.round(r.issueRate * 100)}%</td><td><span style={{ padding: '4px 10px', borderRadius: 12, background: flag(r) === 'On track' ? '#EEF4DC' : '#FFD9C7', fontWeight: 600, fontSize: 12 }}>{flag(r)}</span></td></tr>)}
            {!rows.length && <tr><td colSpan={8} style={{ color: 'var(--muted)' }}>No orders yet.</td></tr>}</tbody></table></div>
      </section>
    </main>
  );
}
