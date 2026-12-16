import { describe, it, expect } from 'vitest';
import { buildOverview } from './overview';
const t = '2026-12-16';
const order = (o: object) => ({ status: 'paid', kind: 'counter', total: 100, paidAt: t + 'T10:00:00Z', items: [{ name: 'Bread', qty: 2, unitPrice: 50 }], ...o }) as never;
const inv = (o: object) => ({ kind: 'invoice', status: 'unpaid', issuedAt: t + 'T09:00:00Z', subtotal: 1000, balance: 1150, lines: [{ description: 'Tile', qty: 5, lineTotal: 1000 }], ...o }) as never;
describe('buildOverview', () => {
  it('today, yesterday, month and the 7 day series count till sales, invoices and credit notes on their own days', () => {
    const o = buildOverview({ today: t, products: [], jobs: [], orders: [order({}), order({ paidAt: '2026-12-15T10:00:00Z', total: 40 }), order({ status: 'void' })],
      docs: [inv({}), inv({ issuedAt: '2026-12-14T09:00:00Z', credits: [{ at: t + 'T12:00:00Z', subtotal: 200 }] })] });
    expect(o.today).toEqual({ sales: 900, orders: 1, invoices: 1 }); expect(o.yesterdaySales).toBe(40); expect(o.monthSales).toBe(100 + 40 + 1000 + 1000 - 200);
    expect(o.series).toHaveLength(7); expect(o.series[6]).toEqual({ date: t, sales: 900 }); expect(o.series[0].date).toBe('2026-12-10'); expect(o.series[4]).toEqual({ date: '2026-12-14', sales: 1000 });
  });
  it('top products by revenue, low stock, receivables, jobs, open table orders', () => {
    const p = (n: string, stock: number, extra = {}) => ({ id: n, name: n, trackStock: true, available: true, stock, lowStockAt: 5, size: '60x60', ...extra }) as never;
    const o = buildOverview({ today: t, orders: [order({}), order({ kind: 'table', status: 'ready' })], products: [p('a', 2), p('b', 50), p('c', 0), p('d', 1, { trackStock: false })],
      docs: [inv({ balance: 300, dueAt: '2026-12-01' }), inv({ balance: 0, status: 'paid' })], jobs: [{ status: 'scheduled', scheduledFor: '2026-12-10' }, { status: 'in_progress', scheduledFor: t }, { status: 'scheduled', scheduledFor: '2026-12-20' }, { status: 'done', scheduledFor: t }] as never });
    expect(o.topProducts[0]).toMatchObject({ name: 'Tile', qty: 10, revenue: 2000 }); expect(o.lowStock.map(x => x.id)).toEqual(['c', 'a']);
    expect(o.receivables).toEqual({ total: 300, overdueCount: 1, overdueAmount: 300 }); expect(o.jobs).toEqual({ today: 1, late: 1, upcoming: 1 }); expect(o.openTableOrders).toBe(1);
  });
});
