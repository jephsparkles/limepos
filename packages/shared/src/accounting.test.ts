import { describe, it, expect } from 'vitest';
import { buildFinancials, periodFor } from './accounting';
const prod = (id: string, cost: number, price: number, stock = 0, wh = 0) => ({ id, name: id, category: 'c', costPrice: cost, price, trackStock: true, stock, warehouseStock: wh, lowStockAt: 1, available: true }) as never;
const base = { orders: [], payments: [], docs: [], expenses: [], pos: [], products: [prod('t', 100, 185, 10, 40)], from: '2026-12-01', to: '2026-12-31', today: '2026-12-16' };
const inv = (o: object) => ({ kind: 'invoice', status: 'unpaid', issuedAt: '2026-12-10T09:00:00Z', subtotal: 1850, taxes: [{ name: 'VAT', rate: 15, amount: 277.5 }], total: 2127.5, paid: 0, balance: 2127.5, payments: [], lines: [{ productId: 't', qty: 10, unitPrice: 185, lineTotal: 1850 }], ...o }) as never;
describe('buildFinancials', () => {
  it('invoices and POS sales: revenue ex-tax, cost of goods, gross and net profit after expenses', () => {
    const r = buildFinancials({ ...base, docs: [inv({})], orders: [{ status: 'paid', total: 370, paidAt: '2026-12-12T10:00:00Z', items: [{ productId: 't', qty: 2 }] }] as never,
      expenses: [{ id: 'e', date: '2026-12-05', category: 'Rent', amount: 300 }, { id: 'v', date: '2026-12-06', category: 'Rent', amount: 999, voidedAt: 'x' }, { id: 'o', date: '2026-11-30', category: 'Rent', amount: 500 }] as never });
    expect(r.revenue).toMatchObject({ pos: 370, invoices: 1850, credits: 0, net: 2220 }); expect(r.cogs).toBe(1200); expect(r.grossProfit).toBe(1020); expect(r.grossMarginPct).toBe(45.9);
    expect(r.expenses).toEqual({ total: 300, byCategory: [{ category: 'Rent', amount: 300 }] }); expect(r.netProfit).toBe(720); expect(r.vat).toEqual([{ name: 'VAT', collected: 277.5 }]);
  });
  it('credit notes reduce revenue and VAT; restocked goods give their cost back', () => {
    const d = inv({ credits: [{ at: '2026-12-11T09:00:00Z', subtotal: 370, taxes: [{ name: 'VAT', amount: 55.5 }], restock: true, lines: [{ index: 0, qty: 2 }] }] });
    const r = buildFinancials({ ...base, docs: [d] }); expect(r.revenue.net).toBe(1480); expect(r.cogs).toBe(800); expect(r.vat[0].collected).toBe(222);
  });
  it('void invoices and invoices outside the period do not count', () => {
    const r = buildFinancials({ ...base, docs: [inv({ status: 'void' }), inv({ issuedAt: '2026-11-30T23:00:00Z' })] }); expect(r.revenue.net).toBe(0); expect(r.grossMarginPct).toBeNull();
  });
  it('cash movements by method; refunds and supplier payments go out', () => {
    const r = buildFinancials({ ...base, payments: [{ kind: 'payment', method: 'cash', amount: 100, at: '2026-12-02T00:00:00Z' }, { kind: 'refund', method: 'cash', amount: 20, at: '2026-12-03T00:00:00Z' }] as never,
      docs: [inv({ payments: [{ method: 'momo', amount: 500, at: '2026-12-10T10:00:00Z' }], refunds: [{ amount: 50, at: '2026-12-12T10:00:00Z' }] })], pos: [{ status: 'ordered', balance: 0, payments: [{ amount: 400, at: '2026-12-09T10:00:00Z' }] }] as never,
      expenses: [{ id: 'e', date: '2026-12-05', category: 'Rent', amount: 300 }] as never });
    expect(r.moneyIn).toEqual({ cash: 100, momo: 500, card: 0, bank: 0, cheque: 0, total: 600 }); expect(r.moneyOut).toEqual({ expenses: 300, suppliers: 400, refunds: 70, total: 770 }); expect(r.netCash).toBe(-170);
  });
  it('receivables age by due date; payables and stock value', () => {
    const r = buildFinancials({ ...base, docs: [inv({ balance: 100, dueAt: '2026-12-20' }), inv({ balance: 200, dueAt: '2026-12-01' }), inv({ balance: 300, dueAt: '2026-10-01' }), inv({ balance: 0 })],
      pos: [{ status: 'ordered', balance: 750, payments: [] }, { status: 'cancelled', balance: 999, payments: [] }] as never });
    expect(r.receivables).toMatchObject({ total: 600, count: 3, current: 100, d1_30: 200, d60plus: 300 }); expect(r.payables).toEqual({ total: 750, count: 1 }); expect(r.stock).toEqual({ atCost: 5000, atRetail: 9250 });
  });
  it('period presets', () => { expect(periodFor('this_month', '2026-12-16')).toEqual({ from: '2026-12-01', to: '2026-12-16' }); expect(periodFor('last_month', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' }); expect(periodFor('last_month', '2026-03-05')).toEqual({ from: '2026-02-01', to: '2026-02-28' }); expect(periodFor('last_30', '2026-12-16').from).toBe('2026-11-17'); });
});
