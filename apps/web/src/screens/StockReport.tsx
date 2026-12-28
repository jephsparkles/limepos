import { useCallback, useEffect, useState } from 'react';
import { fmtGHS, type Module, type StockFlag, type StockReport, type StockRow } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';
import type { Tab } from '../lib/tabs';

const FLAG: Record<StockFlag, { label: string; tone: '' | 'warn' | 'bad' }> = {
  out: { label: 'Out of stock', tone: 'bad' }, move: { label: 'Move to showroom', tone: 'warn' }, low: { label: 'Running low', tone: 'warn' },
  reorder: { label: 'Reorder soon', tone: 'warn' }, slow: { label: 'Slow', tone: '' }, dead: { label: 'No sales in 90 days', tone: 'bad' },
};
const name = (r: StockRow) => <><b>{r.name}</b>{r.variant && <span className="hint"> · {r.variant}</span>}</>;
const when = (iso?: string) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'never');

export function StockReportScreen({ modules, go }: { modules: Module[]; go: (t: Tab) => void }) {
  const warehouse = modules.includes('warehouse');
  const [r, setR] = useState<StockReport | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState<string | null>(null); const [note, setNote] = useState('');
  const load = useCallback(() => api.stockReport().then(x => { setR(x); setErr(''); }).catch(e => setErr(errText(e))), []);
  useEffect(() => { load(); }, [load]);
  async function move(row: StockRow) {
    if (busy) return; setBusy(row.id); setErr(''); setNote('');
    try { await api.transfer(row.id, row.moveQty, 'warehouse'); setNote(`Moved ${row.moveQty} × ${row.name} to the showroom.`); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(null); }
  }
  const s = r?.summary;
  return (
    <div className="page">
      <div className="row" style={{ flexWrap: 'wrap' }}><h2 className="display" style={{ margin: 0 }}>Stock report</h2><button className="btn ghost small" onClick={() => go('products')}>Open products</button></div>
      <p className="hint" style={{ margin: 0 }}>What is selling, what is sitting, and what needs your attention. Based on the last 30 and 90 days of sales{warehouse ? ' across your showroom and warehouse' : ''}.</p>
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}
      {note && <div className="msg ok" role="status">{note}</div>}
      {!r && !err && <p className="hint" role="status">Loading…</p>}
      {r && s && <>
        <section className="kpis4" aria-label="Stock summary">
          <div className="tile g"><span className="tl">Stock value at cost</span><span className="tv">{fmtGHS(s.costValue)}</span><span className="ts">{s.items} products · {Math.round(s.units).toLocaleString()} units</span></div>
          <div className="tile g2"><span className="tl">Worth at selling price</span><span className="tv">{fmtGHS(s.retailValue)}</span><span className="ts">{warehouse ? `Showroom ${fmtGHS(s.showroomCost)} · Warehouse ${fmtGHS(s.warehouseCost)} (cost)` : 'Before tax'}</span></div>
          <div className="tile o"><span className="tl">Need attention</span><span className="tv">{r.attention.length}</span><span className="ts">{s.out} out · {s.low + s.reorder} low or running out{warehouse ? ` · ${s.move} to move` : ''}</span></div>
          <div className="tile b"><span className="tl">Money sitting idle</span><span className="tv">{fmtGHS(s.deadCost)}</span><span className="ts">{s.dead} product{s.dead === 1 ? '' : 's'} with no sales in 90 days</span></div>
        </section>

        <section className="card" aria-label="Needs attention"><h3 className="display sect">Needs attention</h3>
          {!r.attention.length ? <p className="hint" style={{ margin: 0 }}>✅ Nothing needs attention. Stock is healthy for the pace you are selling.</p> :
            <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Product</th><th>Source</th>{warehouse && <th>Showroom</th>}{warehouse && <th>Warehouse</th>}<th>{warehouse ? 'Total' : 'In stock'}</th><th>Sold (30d)</th><th>Lasts</th><th>What to do</th></tr></thead><tbody>
              {r.attention.map(x => <tr key={x.id}><td>{name(x)}</td><td>{x.sourcing ? <span className={`chip${x.sourcing === 'foreign' ? ' warn' : ''}`}>{x.sourcing === 'foreign' ? 'Foreign' : 'Local'}</span> : '—'}</td>{warehouse && <td className="mono">{x.showroom}</td>}{warehouse && <td className="mono">{x.warehouse}</td>}<td className="mono">{x.total}</td><td className="mono">{x.sold30}</td><td className="mono">{x.coverDays === null ? '—' : `${x.coverDays} d`}</td>
                <td><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {x.flags.filter(f => f !== 'dead' && f !== 'slow').map(f => <span key={f} className={`chip${FLAG[f].tone ? ' ' + FLAG[f].tone : ''}`}>{FLAG[f].label}</span>)}
                  {x.flags.includes('move') && x.moveQty > 0 && <button className="btn ghost small" disabled={busy === x.id} onClick={() => move(x)}>{busy === x.id ? 'Moving…' : `Move ${x.moveQty} to showroom`}</button>}
                  {x.reorderQty > 0 && !x.flags.includes('move') && <span className="hint">Buy about {x.reorderQty}</span>}
                  {x.reorderQty > 0 && x.flags.includes('move') && x.warehouse < x.moveQty && <span className="hint">Then buy about {x.reorderQty}</span>}</span></td></tr>)}
            </tbody></table></div>}</section>

        <div className="dgrid">
          <section className="card c6" aria-label="Fast movers"><h3 className="display sect">What is moving <span className="hint" style={{ fontWeight: 400 }}>· last 30 days</span></h3>
            {!r.movers.length ? <p className="hint" style={{ margin: 0 }}>No sales in the last 30 days yet.</p> :
              r.movers.map(x => <div className="toprow" key={x.id}><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{name(x)} <span className="hint">× {x.sold30}</span></span><span className="mono">{fmtGHS(x.revenue30)}</span><span className="meter" aria-hidden="true"><i style={{ width: `${Math.max(4, x.sold30 / r.movers[0].sold30 * 100)}%` }} /></span></div>)}</section>
          <section className="card c6" aria-label="Slow and idle stock"><h3 className="display sect">Slow and idle stock</h3>
            {!r.slow.length ? <p className="hint" style={{ margin: 0 }}>Everything in stock has sold recently.</p> : <>
              <p className="hint" style={{ margin: '0 0 4px' }}>Biggest money tied up first. New products with no sales yet also appear here. Consider a discount, a bundle, or stop reordering.</p>
              <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Product</th><th>In stock</th><th>Cost tied up</th><th>Last sold</th></tr></thead><tbody>
                {r.slow.slice(0, 12).map(x => <tr key={x.id}><td>{name(x)}</td><td className="mono">{x.total}</td><td className="mono">{fmtGHS(x.costValue)}</td><td>{x.flags.includes('dead') ? <span className="chip bad">None in 90 days</span> : when(x.lastSold)}</td></tr>)}</tbody></table></div></>}</section>
        </div>
      </>}
    </div>
  );
}
