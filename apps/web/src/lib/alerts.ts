import { fmtGHS, type Overview } from '@limepos/shared';
import type { Tab } from './tabs';
export interface Alert { key: string; tone: 'warn' | 'bad'; icon: string; title: string; sub: string; to: Tab }
/** The things a manager should look at today, in order of how much they cost. */
export function buildAlerts(o: Overview, f: { docs: boolean; jobs: boolean; products: boolean }, delayed = 0): Alert[] {
  const out: Alert[] = [];
  if (f.docs && o.receivables.overdueCount > 0) out.push({ key: 'od', tone: 'bad', icon: '🧾', title: `${o.receivables.overdueCount} overdue invoice${o.receivables.overdueCount > 1 ? 's' : ''}`, sub: `${fmtGHS(o.receivables.overdueAmount)} past due`, to: 'documents' });
  if (f.jobs && o.jobs.late > 0) out.push({ key: 'lj', tone: 'bad', icon: '🚚', title: `${o.jobs.late} job${o.jobs.late > 1 ? 's' : ''} past the scheduled date`, sub: 'Not started yet', to: 'jobs' });
  if (delayed > 0) out.push({ key: 'dl', tone: 'bad', icon: '⏱️', title: `${delayed} delayed table order${delayed > 1 ? 's' : ''}`, sub: 'Over the 30 minute limit', to: 'kitchen' });
  if (f.products) for (const p of o.lowStock.slice(0, 5)) out.push({ key: p.id, tone: p.stock <= 0 ? 'bad' : 'warn', icon: '📦', title: `${p.name}${p.variant ? ' · ' + p.variant : ''}`, sub: p.stock <= 0 ? 'Sold out' : `${p.stock} left (warn at ${p.lowStockAt})`, to: 'products' });
  return out;
}
