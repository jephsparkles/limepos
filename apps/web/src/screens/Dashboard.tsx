import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtGHS, type Module, type Order, type Overview, type Session } from '@limepos/shared';
import { api, type AttendantRow } from '../lib/api';
import { errText } from '../lib/errors';
import type { Tab } from '../lib/tabs';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const dayName = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' });
const dayLong = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
const short = (n: number) => n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(Math.round(n));

export function Dashboard({ me, modules, go }: { me: Session; modules: Module[]; go: (t: Tab) => void }) {
  const [o, setO] = useState<Overview | null>(null); const [rows, setRows] = useState<AttendantRow[]>([]); const [delays, setDelays] = useState<Order[]>([]); const [err, setErr] = useState(''); const [at, setAt] = useState<Date | null>(null);
  const tables = modules.includes('tables'); const docs = modules.includes('documents'); const jobs = modules.includes('jobs');
  const load = useCallback(() => Promise.all([api.overview(), api.attendantReport(), tables ? api.delays() : Promise.resolve([] as Order[])]).then(([a, b, c]) => { setO(a); setRows(b); setDelays(c); setErr(''); setAt(new Date()); }).catch(e => setErr(errText(e))), [tables]);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  const flag = (r: AttendantRow) => r.issueRate >= 0.1 ? 'Issues high' : r.editsPerOrder >= 2 ? 'Edits high' : 'On track';
  const first = me.name.split(' ')[0];

  const delta = o && o.yesterdaySales > 0 ? Math.round((o.today.sales - o.yesterdaySales) / o.yesterdaySales * 100) : null;
  const todos: { key: string; tone: '' | 'warn' | 'bad'; icon: string; title: string; sub: string; to: Tab }[] = [];
  if (o) {
    for (const p of o.lowStock.slice(0, 4)) todos.push({ key: p.id, tone: p.stock <= 0 ? 'bad' : 'warn', icon: '📦', title: `${p.name}${p.variant ? ' · ' + p.variant : ''}`, sub: p.stock <= 0 ? 'Sold out' : `${p.stock} left (warn at ${p.lowStockAt})`, to: 'products' });
    if (docs && o.receivables.overdueCount > 0) todos.push({ key: 'od', tone: 'bad', icon: '🧾', title: `${o.receivables.overdueCount} overdue invoice${o.receivables.overdueCount > 1 ? 's' : ''}`, sub: `${fmtGHS(o.receivables.overdueAmount)} past due`, to: 'documents' });
    if (jobs && o.jobs.late > 0) todos.push({ key: 'lj', tone: 'bad', icon: '🚚', title: `${o.jobs.late} job${o.jobs.late > 1 ? 's' : ''} past the scheduled date`, sub: 'Not started yet', to: 'jobs' });
    if (tables && delays.length > 0) todos.push({ key: 'dl', tone: 'bad', icon: '⏱️', title: `${delays.length} delayed table order${delays.length > 1 ? 's' : ''}`, sub: 'Over the 30 minute limit', to: 'kitchen' });
  }

  return (
    <div className="page">
      <div className="dash-head">
        <div><h1 className="display">{greeting()}, {first}</h1><span className="hint">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
        <span className="hint" role="status">{at ? `Updated ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Loading…'} · <button className="linkbtn" style={{ minHeight: 0 }} onClick={load}>Refresh</button></span>
      </div>
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}
      <div className="quick" aria-label="Quick actions">
        <button className="btn small" onClick={() => go('counter')}>🛒 New sale</button>
        {docs && <button className="btn ghost small" onClick={() => go('documents')}>🧾 Quote or invoice</button>}
        {modules.includes('products') && <button className="btn ghost small" onClick={() => go('products')}>📦 Products</button>}
        {modules.includes('customers') && <button className="btn ghost small" onClick={() => go('customers')}>👥 Customers</button>}
      </div>

      {!o && !err && <div className="kpis" aria-busy="true">{[0, 1, 2, 3].map(i => <div key={i} className="card kpi" style={{ minHeight: 112, opacity: .5 }} />)}</div>}
      {o && <>
        <section className="kpis" aria-label="Key figures">
          <Kpi icon="💰" label="Today's sales" value={fmtGHS(o.today.sales)} sub={<>{delta === null ? <span>No sales yesterday</span> : <span className={`delta ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}% <span className="hint" style={{ fontWeight: 400 }}>vs yesterday</span></span>}</>} />
          <Kpi icon="📅" label="This month" value={fmtGHS(o.monthSales)} sub={<span>Before tax</span>} />
          <Kpi icon="🧮" label="Sales today" value={String(o.today.orders + o.today.invoices)} sub={<span>{o.today.orders} at the till{docs ? ` · ${o.today.invoices} invoiced` : ''}</span>} />
          {docs && <Kpi icon="🧾" label="Customers owe you" value={fmtGHS(o.receivables.total)} alert={o.receivables.overdueCount > 0} sub={<span>{o.receivables.overdueCount > 0 ? `${o.receivables.overdueCount} overdue` : 'Nothing overdue'}</span>} onClick={() => go('documents')} />}
          {jobs && <Kpi icon="🚚" label="Jobs today" value={String(o.jobs.today)} alert={o.jobs.late > 0} sub={<span>{o.jobs.upcoming} coming up{o.jobs.late ? ` · ${o.jobs.late} late` : ''}</span>} onClick={() => go('jobs')} />}
          {tables && <Kpi icon="🍽️" label="Open table orders" value={String(o.openTableOrders)} alert={delays.length > 0} sub={<span>{delays.length ? `${delays.length} delayed` : 'All on time'}</span>} onClick={() => go('kitchen')} />}
        </section>

        <div className="dash-grid">
          <section className="card" aria-label="Sales over the last 7 days"><div className="row"><h2 className="display" style={{ margin: 0, fontSize: 17 }}>Sales, last 7 days</h2><span className="hint">{fmtGHS(o.series.reduce((s, d) => s + d.sales, 0))} total</span></div><SalesChart series={o.series} /></section>
          <section className="card" aria-label="Top sellers"><h2 className="display" style={{ margin: '0 0 6px', fontSize: 17 }}>Top sellers <span className="hint" style={{ fontWeight: 400 }}>· last 30 days</span></h2>
            {!o.topProducts.length && <p className="hint" style={{ margin: 0 }}>Nothing sold yet. Your best sellers will show here.</p>}
            {o.topProducts.map(p => <div className="toprow" key={p.name}><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}><b>{p.name}</b> <span className="hint">× {p.qty}</span></span><span className="mono">{fmtGHS(p.revenue)}</span><span className="meter" aria-hidden="true"><i style={{ width: `${Math.max(4, p.revenue / o.topProducts[0].revenue * 100)}%` }} /></span></div>)}</section>
        </div>

        <div className="dash-grid">
          <section className="card" aria-label="Needs attention"><h2 className="display" style={{ margin: '0 0 4px', fontSize: 17 }}>Needs your attention</h2>
            {!todos.length && <div className="todo"><span className="t-ico" aria-hidden="true">✅</span><span className="grow"><b>All clear.</b><br /><span className="hint">Stock is healthy and nothing is overdue.</span></span></div>}
            {todos.map(t => <div className={`todo ${t.tone}`} key={t.key}><span className="t-ico" aria-hidden="true">{t.icon}</span><span className="grow"><b>{t.title}</b><br /><span className="hint">{t.sub}</span></span>{(t.to !== 'products' || modules.includes('products')) && <button className="btn ghost small" onClick={() => go(t.to)}>Open</button>}</div>)}</section>
          <section className="card" aria-label="Attendant performance"><h2 className="display" style={{ margin: '0 0 6px', fontSize: 17 }}>Team performance</h2>
            {!rows.length ? <p className="hint" style={{ margin: 0 }}>No orders yet.</p> : <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Name</th><th>Orders</th><th>Revenue</th><th>Status</th></tr></thead><tbody>
              {rows.map(r => <tr key={r.attendantId}><td><b>{r.name}</b></td><td className="mono">{r.orders}</td><td className="mono">{fmtGHS(r.revenue)}</td><td><span className={`chip${flag(r) === 'On track' ? '' : ' warn'}`}>{flag(r)}</span></td></tr>)}</tbody></table></div>}</section>
        </div>
      </>}
    </div>
  );
}

function Kpi({ icon, label, value, sub, alert, onClick }: { icon: string; label: string; value: string; sub: React.ReactNode; alert?: boolean; onClick?: () => void }) {
  const inner = <><span className="k-label"><span className="k-ico" aria-hidden="true">{icon}</span>{label}</span><span className="k-val">{value}</span><span className="k-sub">{sub}</span></>;
  return onClick ? <button className={`card kpi${alert ? ' alert' : ''}`} style={{ textAlign: 'left', color: 'inherit', cursor: 'pointer' }} onClick={onClick}>{inner}</button> : <div className={`card kpi${alert ? ' alert' : ''}`}>{inner}</div>;
}

/** One series of daily totals. Bars sit on the baseline, today is full strength, hover or focus shows the exact figure. */
function SalesChart({ series }: { series: Overview['series'] }) {
  const W = 560, H = 220, L = 44, R = 8, T = 16, B = 28; const max = Math.max(...series.map(s => s.sales), 1);
  const step = niceStep(max); const top = Math.ceil(max / step) * step; const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const bw = (W - L - R) / series.length; const y = (v: number) => T + (H - T - B) * (1 - v / top); const [hover, setHover] = useState<number | null>(null); const box = useRef<HTMLDivElement>(null);
  const empty = series.every(s => s.sales === 0);
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily sales for the last 7 days. ${series.map(s => `${dayName(s.date)} ${fmtGHS(s.sales)}`).join(', ')}.`}>
        {ticks.map(t => <g key={t}><line className="gridl" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{short(t)}</text></g>)}
        {series.map((s, i) => { const x = L + i * bw + bw * .2, w = bw * .6, h = Math.max(0, (H - T - B) * s.sales / top), last = i === series.length - 1;
          return (<g key={s.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${dayLong(s.date)}: ${fmtGHS(s.sales)}`}>
            <rect className="bar-hit" x={L + i * bw} y={T} width={bw} height={H - T - B} />
            {h > 0 && <path className={`bar-rect${hover !== null && hover !== i ? ' dim' : !last && hover === null ? ' dim' : ''}`} d={roundTop(x, y(s.sales), w, h, 4)} />}
            <text x={x + w / 2} y={H - 8} textAnchor="middle" style={last ? { fontWeight: 700, fill: 'var(--text)' } : undefined}>{last ? 'Today' : dayName(s.date)}</text>
            {last && s.sales > 0 && hover === null && <text x={x + w / 2} y={y(s.sales) - 6} textAnchor="middle" style={{ fill: 'var(--text)', fontWeight: 700 }}>{short(s.sales)}</text>}</g>); })}
      </svg>
      {hover !== null && <div className="chart-tip" style={{ left: `${(L + hover * bw + bw / 2) / W * 100}%`, top: `${y(series[hover].sales) / H * 100}%` }}>{dayLong(series[hover].date)} · <b>{fmtGHS(series[hover].sales)}</b></div>}
      {empty && <p className="hint" style={{ textAlign: 'center', margin: '-8px 0 0' }}>No sales in the last 7 days yet.</p>}
      <table className="sr-only"><caption>Daily sales, last 7 days</caption><thead><tr><th>Day</th><th>Sales</th></tr></thead><tbody>{series.map(s => <tr key={s.date}><td>{dayLong(s.date)}</td><td>{fmtGHS(s.sales)}</td></tr>)}</tbody></table>
    </div>
  );
}
const niceStep = (max: number) => { const raw = max / 3, p = Math.pow(10, Math.floor(Math.log10(raw || 1))), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
/** A bar with only its top corners rounded, anchored flat on the baseline. */
const roundTop = (x: number, y: number, w: number, h: number, r: number) => { const rr = Math.min(r, w / 2, h); return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`; };
