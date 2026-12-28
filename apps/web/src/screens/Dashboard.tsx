import { useCallback, useEffect, useMemo, useState } from 'react';
import { fmtGHS, periodFor, type DocKind, type Financials, type Module, type Order, type Overview, type Product, type Session, type StaffMember } from '@limepos/shared';
import type { Job } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';
import { buildAlerts } from '../lib/alerts';
import { GROUPS, navFor } from '../lib/nav';
import type { Tab } from '../lib/tabs';
import { SalesChart } from '../components/SalesChart';
import { Icon } from '../components/Icon';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const todayIso = () => new Date().toISOString().slice(0, 10);
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`; };
type DocRow = { id: string; kind: DocKind; number: string; customerName: string; total: number; issuedAt: string };
const MODULE_TONE: Record<string, string> = { sales: 'g', procurement: 'o', inventory: 'b', finance: 'g', hr: 'p', projects: 'g', facilities: 'b', reports: 'p' };

export function Dashboard({ me, modules, go }: { me: Session; modules: Module[]; go: (t: Tab) => void }) {
  const [o, setO] = useState<Overview | null>(null); const [fin, setFin] = useState<Financials | null>(null); const [prods, setProds] = useState<Product[] | null>(null);
  const [staff, setStaff] = useState<StaffMember[] | null>(null); const [jobs, setJobs] = useState<Job[] | null>(null); const [orders, setOrders] = useState<Order[]>([]); const [docs, setDocs] = useState<DocRow[]>([]); const [delayed, setDelayed] = useState(0);
  const [err, setErr] = useState(''); const [at, setAt] = useState<Date | null>(null);
  const has = (m: Module) => modules.includes(m); const tables = has('tables'); const docsOn = has('documents'); const jobsOn = has('jobs');
  const load = useCallback(async () => {
    const range = periodFor('this_month', todayIso());
    const [a, f, p, s, j, od, d, dl] = await Promise.allSettled([api.overview(), has('accounting') ? api.financial(range.from, range.to) : Promise.reject(), has('products') ? api.products() : Promise.reject(), has('staff') ? api.staff() : Promise.reject(), jobsOn ? api.jobs() : Promise.reject(), api.orders(), docsOn ? api.docs() : Promise.reject(), tables ? api.delays() : Promise.reject()]);
    if (a.status === 'fulfilled') { setO(a.value); setErr(''); } else setErr(errText(a.reason));
    if (f.status === 'fulfilled') setFin(f.value); if (p.status === 'fulfilled') setProds(p.value); if (s.status === 'fulfilled') setStaff(s.value); if (j.status === 'fulfilled') setJobs(j.value);
    if (od.status === 'fulfilled') setOrders(od.value); if (d.status === 'fulfilled') setDocs(d.value as DocRow[]); if (dl.status === 'fulfilled') setDelayed(dl.value.length);
    setAt(new Date());
  }, [modules]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const alerts = o ? buildAlerts(o, { docs: docsOn, jobs: jobsOn, products: has('products') }, delayed) : [];
  const delta = o && o.yesterdaySales > 0 ? Math.round((o.today.sales - o.yesterdaySales) / o.yesterdaySales * 100) : null;
  const stock = useMemo(() => { if (!prods) return null; const t = prods.filter(p => p.trackStock && p.available); const out = t.filter(p => p.stock <= 0).length, low = t.filter(p => p.stock > 0 && p.stock <= p.lowStockAt).length; return { total: t.length, out, low, ok: t.length - out - low }; }, [prods]);
  const activity = useMemo(() => {
    const rows = [...orders.map(x => ({ key: 'o' + x.id, at: x.createdAt, icon: '🛒', text: `${x.kind === 'table' ? `Table order ${x.table ?? ''}` : 'Sale'} ${fmtGHS(x.total)} by ${x.attendantName}` })), ...docs.map(x => ({ key: 'd' + x.id, at: x.issuedAt, icon: '🧾', text: `${x.kind === 'quote' ? 'Quote' : 'Invoice'} ${x.number} for ${x.customerName} · ${fmtGHS(x.total)}` }))];
    return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  }, [orders, docs]);
  const j = useMemo(() => { if (!jobs) return null; const month = todayIso().slice(0, 7); return { sched: jobs.filter(x => x.status === 'scheduled').length, going: jobs.filter(x => x.status === 'in_progress').length, done: jobs.filter(x => x.status === 'done' && (x.completedAt ?? '').startsWith(month)).length, upcoming: jobs.filter(x => (x.status === 'scheduled' || x.status === 'in_progress') && x.scheduledFor >= todayIso()).sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor)).slice(0, 4) }; }, [jobs]);
  const modTiles = navFor(me.role, modules, me.grants, me.platform).filter(g => !['dashboard', 'settings', 'help', 'platform'].includes(g.id));
  const pct = (n: number, t: number) => (t ? Math.round(n / t * 100) : 0);
  const first = me.name.split(' ')[0];

  return (
    <div className="page dash">
      <div className="dash-head">
        <div><h1 className="display">{greeting()}, {first}</h1><span className="hint">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
        <span className="hint" role="status">{at ? `Updated ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Loading…'} · <button className="linkbtn" style={{ minHeight: 0 }} onClick={load}>Refresh</button></span>
      </div>
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}

      <section className="kpis4" aria-label="Key figures">
        <Tile tone="g" icon="chart" label="Sales this month" value={o ? fmtGHS(o.monthSales) : '…'} sub={o ? `${fmtGHS(o.today.sales)} today` : ''} />
        <Tile tone="g2" icon="cart" label="Today's sales" value={o ? String(o.today.orders + o.today.invoices) : '…'} sub={o ? (delta === null ? 'No sales yesterday' : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs yesterday`) : ''} />
        {docsOn ? <Tile tone="b" icon="doc" label="Customer receivables" value={o ? fmtGHS(o.receivables.total) : '…'} sub={o ? (o.receivables.overdueCount ? `${o.receivables.overdueCount} overdue` : 'Nothing overdue') : ''} onClick={() => go('documents')} />
          : <Tile tone="b" icon="cook" label="Open table orders" value={o ? String(o.openTableOrders) : '…'} sub={delayed ? `${delayed} delayed` : 'All on time'} onClick={() => go('kitchen')} />}
        <Tile tone="o" icon="help" label="Needs attention" value={o ? String(alerts.length) : '…'} sub={alerts.length ? 'See the list below' : 'All clear'} />
      </section>

      <div className="dgrid">
        <section className="card c5" aria-label="Sales overview"><div className="row"><h2 className="display sect"><span className="si" aria-hidden="true"><Icon name="chart" size={18} /></span>Sales overview</h2><span className="hint">Last 7 days</span></div>{o ? <SalesChart series={o.series} /> : <p className="hint">Loading…</p>}</section>
        <section className="card c4" aria-label="Business modules"><h2 className="display sect">Business modules</h2>
          <div className="mods">{modTiles.map(g => <button key={g.id} className={`mod ${MODULE_TONE[g.id] ?? 'g'}`} onClick={() => go(g.tabs[0].id)}><span className="mi"><Icon name={g.icon} size={26} /></span><span>{g.label}{g.soon ? <small> soon</small> : null}</span></button>)}</div></section>
        <section className="card c3" aria-label="Quick actions"><h2 className="display sect"><span className="si" aria-hidden="true">⚡</span>Quick actions</h2>
          <div className="qa">
            {has('counter') && <button className="qb g" onClick={() => go('counter')}><Icon name="cart" size={20} />New sale</button>}
            {docsOn && <button className="qb d" onClick={() => go('documents')}><Icon name="doc" size={20} />Quote or invoice</button>}
            {has('purchasing') && <button className="qb b" onClick={() => go('purchasing')}><Icon name="bag" size={20} />Buy from supplier</button>}
            {has('accounting') && <button className="qb o" onClick={() => go('accounting')}><Icon name="coins" size={20} />Expenses</button>}
            <button className="qb w" onClick={() => go('reports')}><Icon name="chart" size={20} />View reports</button>
          </div></section>

        <section className="card c3" aria-label="Finance summary"><h2 className="display sect"><span className="si" aria-hidden="true"><Icon name="coins" size={18} /></span>Finance <span className="hint" style={{ fontWeight: 400 }}>· this month</span></h2>
          {!fin ? <p className="hint">{has('accounting') ? 'Loading…' : 'Not available for your role.'}</p> : <>
            <FinRow icon="💰" tone="g" label="Net sales" value={fin.revenue.net} /><FinRow icon="➖" tone="r" label="Expenses" value={fin.expenses.total} /><FinRow icon="📈" tone="b" label="Net profit" value={fin.netProfit} bold />
            <p className="hint" style={{ margin: '6px 0 0' }}>Profit is an estimate. <button className="linkbtn" style={{ minHeight: 0 }} onClick={() => go('accounting')}>Open Finance</button></p></>}</section>
        <section className="card c3" aria-label="Inventory status"><h2 className="display sect"><span className="si" aria-hidden="true"><Icon name="box" size={18} /></span>Inventory status</h2>
          {!stock ? <p className="hint">{has('products') ? 'Loading…' : 'Not available for your role.'}</p> : !stock.total ? <p className="hint">No tracked products yet.</p> :
            <div className="donutrow"><Donut parts={[{ v: stock.ok, c: 'var(--ok)' }, { v: stock.low, c: 'var(--amber)' }, { v: stock.out, c: 'var(--bad)' }]} label={`${pct(stock.ok, stock.total)}%`} sub="In stock" />
              <ul className="legend"><li><i style={{ background: 'var(--ok)' }} />In stock <b>{pct(stock.ok, stock.total)}%</b></li><li><i style={{ background: 'var(--amber)' }} />Low stock <b>{pct(stock.low, stock.total)}%</b></li><li><i style={{ background: 'var(--bad)' }} />Out of stock <b>{pct(stock.out, stock.total)}%</b></li></ul></div>}</section>
        <section className="card c3" aria-label="HR snapshot"><h2 className="display sect"><span className="si" aria-hidden="true"><Icon name="people" size={18} /></span>HR snapshot</h2>
          {!staff ? <p className="hint">{has('staff') ? 'Loading…' : 'Not available for your role.'}</p> : <>
            <FinRow icon="👥" tone="b" label="Team members" value={staff.length} plain /><FinRow icon="✅" tone="g" label="Active" value={staff.filter(x => !x.disabled).length} plain /><FinRow icon="🔒" tone="p" label="Switched off" value={staff.filter(x => x.disabled).length} plain />
            <p className="hint" style={{ margin: '6px 0 0' }}>Payroll and leave are planned for a later release.</p></>}</section>
        <section className="card c3" aria-label="Notifications"><h2 className="display sect"><span className="si" aria-hidden="true">🔔</span>Notifications</h2>
          {!o ? <p className="hint">Loading…</p> : !alerts.length ? <div className="todo"><span className="t-ico" aria-hidden="true">✅</span><span className="grow"><b>All clear.</b><br /><span className="hint">Stock is healthy and nothing is overdue.</span></span></div> :
            alerts.slice(0, 4).map(t => <div className={`todo ${t.tone}`} key={t.key}><span className="t-ico" aria-hidden="true">{t.icon}</span><span className="grow"><b>{t.title}</b><br /><span className="hint">{t.sub}</span></span><button className="btn ghost small" onClick={() => go(t.to)}>Open</button></div>)}</section>

        <section className="card c4" aria-label="Recent activities"><h2 className="display sect"><span className="si" aria-hidden="true">🕘</span>Recent activities</h2>
          {!activity.length ? <p className="hint">Nothing yet. Sales and invoices will show here.</p> : activity.map(a => <div className="act" key={a.key}><span aria-hidden="true">{a.icon}</span><span className="grow">{a.text}</span><span className="hint">{ago(a.at)}</span></div>)}</section>
        <section className="card c4" aria-label="Project progress"><h2 className="display sect"><span className="si" aria-hidden="true"><Icon name="truck" size={18} /></span>Deliveries &amp; installs</h2>
          {!j ? <p className="hint">{jobsOn ? 'Loading…' : 'Not used by this kind of business.'}</p> : (() => { const t = j.sched + j.going + j.done; return <>
            <Bar label="Scheduled" n={j.sched} p={pct(j.sched, t)} tone="b" /><Bar label="In progress" n={j.going} p={pct(j.going, t)} tone="o" /><Bar label="Done this month" n={j.done} p={pct(j.done, t)} tone="g" />
            {!t && <p className="hint" style={{ margin: '6px 0 0' }}>No jobs yet.</p>}</>; })()}</section>
        <section className="card c4" aria-label="Upcoming"><h2 className="display sect"><span className="si" aria-hidden="true">📅</span>Upcoming jobs</h2>
          {!j?.upcoming.length ? <p className="hint">{jobsOn ? 'No upcoming deliveries or installs.' : 'Not used by this kind of business.'}</p> : j.upcoming.map(x => <div className="act" key={x.id}><span aria-hidden="true">{x.type === 'installation' ? '🛠️' : '🚚'}</span><span className="grow"><b>{x.customerName}</b><br /><span className="hint">{x.number} · {x.siteAddress}</span></span><span className="mono hint">{new Date(x.scheduledFor + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div>)}</section>
      </div>
      <span hidden>{GROUPS.length}</span>
    </div>
  );
}

const TONE_ICON = 'ico';
function Tile({ tone, icon, label, value, sub, onClick }: { tone: 'g' | 'g2' | 'b' | 'o'; icon: Parameters<typeof Icon>[0]['name']; label: string; value: string; sub: string; onClick?: () => void }) {
  const inner = <><span className={`${TONE_ICON}-big`} aria-hidden="true"><Icon name={icon} size={46} /></span><span className="tl">{label}</span><span className="tv">{value}</span><span className="ts">{sub}</span></>;
  return onClick ? <button className={`tile ${tone}`} onClick={onClick}>{inner}</button> : <div className={`tile ${tone}`}>{inner}</div>;
}
const FinRow = ({ icon, tone, label, value, bold, plain }: { icon: string; tone: string; label: string; value: number; bold?: boolean; plain?: boolean }) => (
  <div className="frow"><span className={`fi ${tone}`} aria-hidden="true">{icon}</span><span className="grow">{bold ? <b>{label}</b> : label}</span><span className="mono">{plain ? value : fmtGHS(value)}</span></div>
);
const Bar = ({ label, n, p, tone }: { label: string; n: number; p: number; tone: string }) => (
  <div className="pbar"><div className="row"><span>{label}</span><span className="mono hint">{n}</span></div><div className={`track ${tone}`} role="img" aria-label={`${label}: ${n}`}><i style={{ width: `${Math.max(n ? 4 : 0, p)}%` }} /></div></div>
);
function Donut({ parts, label, sub }: { parts: { v: number; c: string }[]; label: string; sub: string }) {
  const total = parts.reduce((s, p) => s + p.v, 0) || 1; const r = 42, C = 2 * Math.PI * r; let off = 0;
  return (
    <svg viewBox="0 0 120 120" width="130" height="130" role="img" aria-label={`${label} ${sub}`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--line)" strokeWidth="14" />
      {parts.filter(p => p.v > 0).map((p, i) => { const len = p.v / total * C; const el = <circle key={i} cx="60" cy="60" r={r} fill="none" stroke={p.c} strokeWidth="14" strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 60 60)" />; off += len; return el; })}
      <text x="60" y="58" textAnchor="middle" style={{ font: "700 20px 'DM Sans'", fill: 'var(--text)' }}>{label}</text><text x="60" y="76" textAnchor="middle" style={{ font: "500 11px Inter", fill: 'var(--muted)' }}>{sub}</text>
    </svg>
  );
}
