import { useRef, useState } from 'react';
import { fmtGHS, type Overview } from '@limepos/shared';

const dayName = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' });
const dayLong = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
const short = (n: number) => n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(Math.round(n));

/** One series of daily totals. Bars sit on the baseline, today is full strength, hover or focus shows the exact figure. */
export function SalesChart({ series }: { series: Overview['series'] }) {
  const W = 560, H = 220, L = 44, R = 8, T = 16, B = 28; const max = Math.max(...series.map(s => s.sales), 0) || 100;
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
