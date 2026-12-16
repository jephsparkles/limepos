import { useCallback, useEffect, useState } from 'react';
import { fmtGHS, type Module, type Overview, type Session } from '@limepos/shared';
import { api, type AttendantRow } from '../lib/api';
import { errText } from '../lib/errors';
import { SalesChart } from '../components/SalesChart';
import type { Tab } from '../lib/tabs';

export function Reports({ modules, go }: { me: Session; modules: Module[]; go: (t: Tab) => void }) {
  const [o, setO] = useState<Overview | null>(null); const [rows, setRows] = useState<AttendantRow[]>([]); const [err, setErr] = useState('');
  const load = useCallback(() => Promise.all([api.overview(), api.attendantReport()]).then(([a, b]) => { setO(a); setRows(b); setErr(''); }).catch(e => setErr(errText(e))), []);
  useEffect(() => { load(); }, [load]);
  const flag = (r: AttendantRow) => r.issueRate >= 0.1 ? 'Issues high' : r.editsPerOrder >= 2 ? 'Edits high' : 'On track';
  return (
    <div className="page">
      <div className="row" style={{ flexWrap: 'wrap' }}><h2 className="display" style={{ margin: 0 }}>Reports &amp; analytics</h2>
        {modules.includes('accounting') && <button className="btn ghost small" onClick={() => go('accounting')}>Profit &amp; loss, cash and tax reports →</button>}</div>
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}
      {!o && !err && <p className="hint" role="status">Loading…</p>}
      {o && <>
        <div className="dgrid">
          <section className="card c7" aria-label="Sales over the last 7 days"><div className="row"><h3 className="display" style={{ margin: 0 }}>Sales, last 7 days</h3><span className="hint">{fmtGHS(o.series.reduce((s, d) => s + d.sales, 0))} total</span></div><SalesChart series={o.series} /></section>
          <section className="card c5" aria-label="Top sellers"><h3 className="display" style={{ margin: '0 0 6px' }}>Top sellers <span className="hint" style={{ fontWeight: 400 }}>· last 30 days</span></h3>
            {!o.topProducts.length && <p className="hint" style={{ margin: 0 }}>Nothing sold yet.</p>}
            {o.topProducts.map(p => <div className="toprow" key={p.name}><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}><b>{p.name}</b> <span className="hint">× {p.qty}</span></span><span className="mono">{fmtGHS(p.revenue)}</span><span className="meter" aria-hidden="true"><i style={{ width: `${Math.max(4, p.revenue / o.topProducts[0].revenue * 100)}%` }} /></span></div>)}</section>
        </div>
        <section className="card" aria-label="Team performance"><h3 className="display" style={{ margin: '0 0 6px' }}>Team performance</h3>
          {!rows.length ? <p className="hint" style={{ margin: 0 }}>No orders yet.</p> : <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Name</th><th>Orders</th><th>Revenue</th><th>Avg sale</th><th>Edits / order</th><th>Status</th></tr></thead><tbody>
            {rows.map(r => <tr key={r.attendantId}><td><b>{r.name}</b></td><td className="mono">{r.orders}</td><td className="mono">{fmtGHS(r.revenue)}</td><td className="mono">{fmtGHS(r.avgTicket)}</td><td className="mono">{r.editsPerOrder.toFixed(1)}</td><td><span className={`chip${flag(r) === 'On track' ? '' : ' warn'}`}>{flag(r)}</span></td></tr>)}</tbody></table></div>}</section>
      </>}
    </div>
  );
}
