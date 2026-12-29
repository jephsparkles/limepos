import { fromPesewas, toPesewas } from './money';
import type { Doc } from './documents';
import type { PurchaseOrder } from './purchasing';
import type { Order, PaymentEntry, PaymentMethod, Product } from './types';

export const EXPENSE_CATEGORIES = ['Rent', 'Utilities', 'Salaries & wages', 'Transport & fuel', 'Marketing', 'Repairs & maintenance', 'Bank & MoMo charges', 'Taxes & levies', 'Other'] as const;
export interface Expense { id: string; date: string; category: string; description: string; amount: number; method: PaymentMethod; reference?: string; by: string; byName: string; createdAt: string; voidedAt?: string; voidReason?: string }

export interface Financials {
  period: { from: string; to: string };
  revenue: { pos: number; invoices: number; credits: number; net: number };   // all figures exclude tax
  cogs: number; grossProfit: number; grossMarginPct: number | null;
  expenses: { total: number; byCategory: { category: string; amount: number }[] };
  netProfit: number;
  moneyIn: { cash: number; momo: number; card: number; bank: number; cheque: number; total: number };
  moneyOut: { expenses: number; suppliers: number; refunds: number; total: number }; netCash: number;
  receivables: { total: number; count: number; current: number; d1_30: number; d31_60: number; d60plus: number };
  payables: { total: number; count: number };
  stock: { atCost: number; atRetail: number };
  vat: { name: string; collected: number }[];
}
export interface FinInput { orders: Order[]; payments: PaymentEntry[]; docs: Doc[]; expenses: Expense[]; pos: PurchaseOrder[]; products: Product[]; from: string; to: string; today: string }

const day = (iso: string) => iso.slice(0, 10);
const within = (iso: string | undefined, from: string, to: string) => !!iso && day(iso) >= from && day(iso) <= to;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Builds the management report. Profit is on an accrual basis (a sale counts when it is made, not when it is paid) and excludes tax.
 * Cost of goods uses each product's CURRENT cost price: orders and invoices do not store the cost at the time of sale. This is an estimate.
 * Purchases are not expenses: they are stock until sold.
 */
export function buildFinancials(i: FinInput): Financials {
  const cost = new Map(i.products.map(p => [p.id, p.costPrice]));
  let pos = 0, inv = 0, credits = 0, cogs = 0;
  const vat = new Map<string, number>();
  for (const o of i.orders) if (o.status === 'paid' && within(o.paidAt ?? o.createdAt, i.from, i.to)) {
    pos += toPesewas(o.total); for (const it of o.items) cogs += Math.round(it.qty * toPesewas(cost.get(it.productId) ?? 0));
  }
  for (const d of i.docs) {
    if (d.kind !== 'invoice' || d.status === 'void') continue;
    if (within(d.issuedAt, i.from, i.to)) {
      inv += toPesewas(d.subtotal); for (const l of d.lines) if (l.productId) cogs += Math.round(l.qty * toPesewas(cost.get(l.productId) ?? 0));
      for (const t of d.taxes) vat.set(t.name, (vat.get(t.name) ?? 0) + toPesewas(t.amount));
    }
    for (const c of d.credits ?? []) if (within(c.at, i.from, i.to)) {
      credits += toPesewas(c.subtotal);
      for (const t of c.taxes) vat.set(t.name, (vat.get(t.name) ?? 0) - toPesewas(t.amount));
      if (c.restock) for (const l of c.lines) { const pid = d.lines[l.index]?.productId; if (pid) cogs -= Math.round(l.qty * toPesewas(cost.get(pid) ?? 0)); }   // goods came back to stock, so their cost is not spent
    }
  }
  const net = pos + inv - credits, gross = net - cogs;
  const exp = i.expenses.filter(e => !e.voidedAt && e.date >= i.from && e.date <= i.to); const cat = new Map<string, number>();
  for (const e of exp) cat.set(e.category, (cat.get(e.category) ?? 0) + toPesewas(e.amount));
  const expTotal = [...cat.values()].reduce((s, v) => s + v, 0);

  const inn = { cash: 0, momo: 0, card: 0, bank: 0, cheque: 0 }; let refunds = 0;
  for (const p of i.payments) if (within(p.at, i.from, i.to)) { if (p.kind === 'payment') inn[p.method] += toPesewas(p.amount); else refunds += toPesewas(p.amount); }
  for (const d of i.docs) { for (const p of d.payments) if (within(p.at, i.from, i.to)) inn[p.method] += toPesewas(p.amount); for (const r of d.refunds ?? []) if (within(r.at, i.from, i.to)) refunds += toPesewas(r.amount); }
  const supp = i.pos.flatMap(p => p.payments).filter(p => within(p.at, i.from, i.to)).reduce((s, p) => s + toPesewas(p.amount), 0);
  const inTotal = inn.cash + inn.momo + inn.card + inn.bank + inn.cheque, outTotal = expTotal + supp + refunds;

  const rec = { total: 0, count: 0, current: 0, d1_30: 0, d31_60: 0, d60plus: 0 };
  for (const d of i.docs) if (d.kind === 'invoice' && d.status !== 'void' && d.balance > 0) {
    const b = toPesewas(d.balance), late = daysBetween(d.dueAt ?? day(d.issuedAt), i.today);
    rec.total += b; rec.count++; if (late <= 0) rec.current += b; else if (late <= 30) rec.d1_30 += b; else if (late <= 60) rec.d31_60 += b; else rec.d60plus += b;
  }
  const open = i.pos.filter(p => p.status !== 'cancelled' && p.balance > 0);
  let atCost = 0, atRetail = 0;
  for (const p of i.products) if (p.trackStock) { const q = Math.max(0, p.stock) + Math.max(0, p.warehouseStock ?? 0); atCost += Math.round(q * toPesewas(p.costPrice)); atRetail += Math.round(q * toPesewas(p.price)); }

  const f = fromPesewas;
  return {
    period: { from: i.from, to: i.to }, revenue: { pos: f(pos), invoices: f(inv), credits: f(credits), net: f(net) }, cogs: f(cogs), grossProfit: f(gross), grossMarginPct: net > 0 ? Math.round(gross / net * 1000) / 10 : null,
    expenses: { total: f(expTotal), byCategory: [...cat].map(([category, a]) => ({ category, amount: f(a) })).sort((a, b) => b.amount - a.amount) }, netProfit: f(gross - expTotal),
    moneyIn: { cash: f(inn.cash), momo: f(inn.momo), card: f(inn.card), bank: f(inn.bank), cheque: f(inn.cheque), total: f(inTotal) }, moneyOut: { expenses: f(expTotal), suppliers: f(supp), refunds: f(refunds), total: f(outTotal) }, netCash: f(inTotal - outTotal),
    receivables: { total: f(rec.total), count: rec.count, current: f(rec.current), d1_30: f(rec.d1_30), d31_60: f(rec.d31_60), d60plus: f(rec.d60plus) },
    payables: { total: f(open.reduce((s, p) => s + toPesewas(p.balance), 0)), count: open.length }, stock: { atCost: f(atCost), atRetail: f(atRetail) },
    vat: [...vat].map(([name, c]) => ({ name, collected: f(c) })),
  };
}

/** Period presets for the report screen, as inclusive YYYY-MM-DD dates. */
export function periodFor(kind: 'this_month' | 'last_month' | 'last_30' | 'this_year', today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number); const pad = (n: number) => String(n).padStart(2, '0'); const last = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  if (kind === 'this_month') return { from: `${y}-${pad(m)}-01`, to: today };
  if (kind === 'last_month') { const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1; return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(last(py, pm))}` }; }
  if (kind === 'last_30') return { from: new Date(Date.parse(today) - 29 * 86_400_000).toISOString().slice(0, 10), to: today };
  return { from: `${y}-01-01`, to: today };
}
