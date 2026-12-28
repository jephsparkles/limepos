import { fromPesewas, toPesewas } from './money';
import type { Doc } from './documents';
import type { Order, Product } from './types';

export type StockFlag = 'out' | 'move' | 'low' | 'reorder' | 'slow' | 'dead';
export interface StockRow {
  sourcing?: 'local' | 'foreign';
  id: string; name: string; variant: string; sku?: string; unit: string;
  showroom: number; warehouse: number; total: number; lowStockAt: number;
  sold30: number; sold90: number; perDay: number; coverDays: number | null;   // null = nothing sold lately, so no way to estimate
  lastSold?: string; costValue: number; retailValue: number;
  flags: StockFlag[]; moveQty: number; reorderQty: number;
}
export interface StockReport {
  asOf: string;
  summary: { items: number; units: number; costValue: number; retailValue: number; showroomCost: number; warehouseCost: number; out: number; low: number; move: number; reorder: number; slow: number; dead: number; deadCost: number };
  attention: StockRow[];   // most urgent first
  movers: (StockRow & { revenue30: number })[];
  slow: StockRow[];        // biggest money tied up first
}
const day = (iso?: string) => (iso ?? '').slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * What is moving and what needs attention. Sales come from till orders and invoices (credit notes taken off).
 * "Cover" is how many days current stock lasts at the last 30 days' pace.
 */
export function buildStockReport(i: { products: Product[]; orders: Order[]; docs: Doc[]; today: string }): StockReport {
  const s30 = addDays(i.today, -29), s90 = addDays(i.today, -89);
  type Acc = { q30: number; q90: number; rev30: number; last?: string };
  const acc = new Map<string, Acc>(); const get = (id: string) => { let a = acc.get(id); if (!a) { a = { q30: 0, q90: 0, rev30: 0 }; acc.set(id, a); } return a; };
  const hit = (id: string | undefined, qty: number, rev: number, d: string) => {
    if (!id || d < s90 || d > i.today) return; const a = get(id); a.q90 += qty; if (d >= s30) { a.q30 += qty; a.rev30 += rev; } if (qty > 0 && (!a.last || d > a.last)) a.last = d;
  };
  for (const o of i.orders) if (o.status === 'paid') for (const it of o.items) hit(it.productId, it.qty, Math.round(it.qty * toPesewas(it.unitPrice)), day(o.paidAt ?? o.createdAt));
  for (const d of i.docs) {
    if (d.kind !== 'invoice' || d.status === 'void') continue;
    for (const l of d.lines) hit(l.productId, l.qty, l.lineTotal ? toPesewas(l.lineTotal) : 0, day(d.issuedAt));
    for (const c of d.credits ?? []) for (const l of c.lines) { const orig = d.lines[l.index]; if (c.restock) hit(orig?.productId, -l.qty, -Math.round(l.qty * toPesewas(l.unitPrice)), day(c.at)); }
  }
  const rows: (StockRow & { revenue30: number })[] = [];
  for (const p of i.products) {
    if (!p.trackStock || !p.available) continue;
    const a = acc.get(p.id) ?? { q30: 0, q90: 0, rev30: 0 }; const showroom = p.stock, warehouse = p.warehouseStock ?? 0, total = Math.max(0, showroom) + Math.max(0, warehouse);
    const perDay = Math.max(0, a.q30) / 30; const cover = perDay > 0 ? total / perDay : null; const flags: StockFlag[] = [];
    if (total <= 0) flags.push('out');
    else {
      if (showroom <= p.lowStockAt && warehouse > 0) flags.push('move');
      if (total <= p.lowStockAt && !flags.includes('move')) flags.push('low');
      if (total <= p.lowStockAt && flags.includes('move')) { /* the move is the fix, nothing more to buy yet */ }
      if (cover !== null && cover <= 14 && !flags.includes('low')) flags.push('reorder');
      if (a.q90 <= 0) flags.push('dead'); else if (a.q30 <= 0) flags.push('slow');
    }
    const moveQty = flags.includes('move') ? Math.min(warehouse, Math.max(1, Math.ceil(Math.max(perDay * 30, p.lowStockAt * 2) - showroom))) : 0;
    const reorderQty = flags.includes('out') || flags.includes('low') || flags.includes('reorder') ? Math.max(1, Math.ceil(Math.max(perDay * 30, p.lowStockAt * 2) - total)) : 0;
    rows.push({ sourcing: p.sourcing, id: p.id, name: p.name, variant: [p.size, p.finish].filter(Boolean).join(' · '), sku: p.sku, unit: p.unit ?? 'each', showroom, warehouse, total, lowStockAt: p.lowStockAt,
      sold30: Math.max(0, a.q30), sold90: Math.max(0, a.q90), perDay: Math.round(perDay * 100) / 100, coverDays: cover === null ? null : Math.round(cover), lastSold: a.last,
      costValue: fromPesewas(Math.round(total * toPesewas(p.costPrice))), retailValue: fromPesewas(Math.round(total * toPesewas(p.price))), flags, moveQty, reorderQty, revenue30: fromPesewas(Math.max(0, a.rev30)) });
  }
  const has = (r: StockRow, f: StockFlag) => r.flags.includes(f); const sum = (xs: number[]) => xs.reduce((s, x) => s + toPesewas(x), 0);
  const prodById = new Map(i.products.map(p => [p.id, p]));
  const cost = (r: StockRow, loc: 'showroom' | 'warehouse') => Math.round(Math.max(0, loc === 'showroom' ? r.showroom : r.warehouse) * toPesewas(prodById.get(r.id)!.costPrice));
  const urgency = (r: StockRow) => (has(r, 'out') ? 0 : has(r, 'move') ? 1 : has(r, 'low') ? 2 : 3) * 1e6 + (r.coverDays ?? 9999);
  const attention = rows.filter(r => has(r, 'out') || has(r, 'move') || has(r, 'low') || has(r, 'reorder')).sort((a, b) => urgency(a) - urgency(b) || b.sold30 - a.sold30);
  const slow = rows.filter(r => has(r, 'slow') || has(r, 'dead')).sort((a, b) => b.costValue - a.costValue);
  return {
    asOf: i.today,
    summary: { items: rows.length, units: rows.reduce((s, r) => s + r.total, 0), costValue: fromPesewas(sum(rows.map(r => r.costValue))), retailValue: fromPesewas(sum(rows.map(r => r.retailValue))),
      showroomCost: fromPesewas(rows.reduce((s, r) => s + cost(r, 'showroom'), 0)), warehouseCost: fromPesewas(rows.reduce((s, r) => s + cost(r, 'warehouse'), 0)),
      out: rows.filter(r => has(r, 'out')).length, low: rows.filter(r => has(r, 'low')).length, move: rows.filter(r => has(r, 'move')).length, reorder: rows.filter(r => has(r, 'reorder')).length,
      slow: rows.filter(r => has(r, 'slow')).length, dead: rows.filter(r => has(r, 'dead')).length, deadCost: fromPesewas(sum(rows.filter(r => has(r, 'dead')).map(r => r.costValue))) },
    attention, movers: rows.filter(r => r.sold30 > 0).sort((a, b) => b.sold30 - a.sold30 || b.revenue30 - a.revenue30).slice(0, 10), slow,
  };
}
