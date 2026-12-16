import { fromPesewas, toPesewas } from './money';
import type { Doc } from './documents';
import type { Job } from './jobs';
import type { Order, Product } from './types';

export interface Overview {
  today: { sales: number; orders: number; invoices: number };
  yesterdaySales: number; monthSales: number;
  series: { date: string; sales: number }[];                      // last 7 days, oldest first
  topProducts: { name: string; qty: number; revenue: number }[];  // last 30 days
  lowStock: { id: string; name: string; variant: string; stock: number; lowStockAt: number }[];
  receivables: { total: number; overdueCount: number; overdueAmount: number };
  jobs: { today: number; late: number; upcoming: number };
  openTableOrders: number;
}
const day = (iso?: string) => (iso ?? '').slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

/** Headline numbers for the dashboard. Sales are before tax: till sales plus invoiced sales, minus credit notes, counted on the day they happened. */
export function buildOverview(i: { orders: Order[]; docs: Doc[]; jobs: Job[]; products: Product[]; today: string }): Overview {
  const perDay = new Map<string, number>(); const add = (d: string, p: number) => perDay.set(d, (perDay.get(d) ?? 0) + p);
  const orderCount = new Map<string, number>(); const invCount = new Map<string, number>();
  const top = new Map<string, { name: string; qty: number; revenue: number }>(); const since = addDays(i.today, -29);
  const bump = (name: string, qty: number, rev: number) => { const t = top.get(name) ?? { name, qty: 0, revenue: 0 }; t.qty += qty; t.revenue += rev; top.set(name, t); };
  for (const o of i.orders) if (o.status === 'paid') {
    const d = day(o.paidAt ?? o.createdAt); add(d, toPesewas(o.total)); orderCount.set(d, (orderCount.get(d) ?? 0) + 1);
    if (d >= since) for (const it of o.items) bump(it.name, it.qty, Math.round(it.qty * toPesewas(it.unitPrice)));
  }
  let owed = 0, overdueN = 0, overdueAmt = 0;
  for (const d of i.docs) {
    if (d.kind !== 'invoice' || d.status === 'void') continue;
    const dd = day(d.issuedAt); add(dd, toPesewas(d.subtotal)); invCount.set(dd, (invCount.get(dd) ?? 0) + 1);
    if (dd >= since) for (const l of d.lines) bump(l.description, l.qty, l.lineTotal ? toPesewas(l.lineTotal) : 0);
    for (const c of d.credits ?? []) add(day(c.at), -toPesewas(c.subtotal));
    if (d.balance > 0) { owed += toPesewas(d.balance); if (d.dueAt && d.dueAt < i.today) { overdueN++; overdueAmt += toPesewas(d.balance); } }
  }
  const series = Array.from({ length: 7 }, (_, k) => { const date = addDays(i.today, k - 6); return { date, sales: fromPesewas(perDay.get(date) ?? 0) }; });
  const month = i.today.slice(0, 7); let monthSales = 0; for (const [d, p] of perDay) if (d.startsWith(month) && d <= i.today) monthSales += p;
  const open = i.jobs.filter(j => j.status === 'scheduled' || j.status === 'in_progress');
  return {
    today: { sales: fromPesewas(perDay.get(i.today) ?? 0), orders: orderCount.get(i.today) ?? 0, invoices: invCount.get(i.today) ?? 0 }, yesterdaySales: fromPesewas(perDay.get(addDays(i.today, -1)) ?? 0), monthSales: fromPesewas(monthSales), series,
    topProducts: [...top.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5).map(t => ({ ...t, revenue: fromPesewas(t.revenue) })),
    lowStock: i.products.filter(p => p.trackStock && p.available && p.stock <= p.lowStockAt).sort((a, b) => a.stock - b.stock).slice(0, 6).map(p => ({ id: p.id, name: p.name, variant: [p.size, p.finish].filter(Boolean).join(' · '), stock: p.stock, lowStockAt: p.lowStockAt })),
    receivables: { total: fromPesewas(owed), overdueCount: overdueN, overdueAmount: fromPesewas(overdueAmt) },
    jobs: { today: open.filter(j => j.scheduledFor === i.today).length, late: open.filter(j => j.status === 'scheduled' && j.scheduledFor < i.today).length, upcoming: open.filter(j => j.scheduledFor > i.today).length },
    openTableOrders: i.orders.filter(o => o.kind === 'table' && (o.status === 'new' || o.status === 'in_progress' || o.status === 'ready')).length,
  };
}
