import { describe, it, expect } from 'vitest';
import { buildStockReport } from './stockReport';
import type { Order, Product } from './types';
import type { Doc } from './documents';
const P = (id: string, o: Partial<Product> = {}): Product => ({ id, name: id, category: 'tiles', price: 100, costPrice: 60, trackStock: true, stock: 10, warehouseStock: 0, lowStockAt: 5, available: true, ...o } as Product);
const order = (productId: string, qty: number, date: string): Order => ({ id: productId + date + qty, status: 'paid', paidAt: date + 'T10:00:00Z', createdAt: date + 'T09:00:00Z', total: qty * 100, items: [{ productId, name: productId, qty, unitPrice: 100 }] } as unknown as Order);
const TODAY = '2026-12-27';
describe('stock report', () => {
  it('flags out of stock, low, move from warehouse, reorder, slow and dead', () => {
    const products = [P('out', { stock: 0 }), P('low', { stock: 3 }), P('move', { stock: 2, warehouseStock: 40 }), P('fast', { stock: 20 }), P('slow', { stock: 10 }), P('dead', { stock: 10 }), P('ok', { stock: 500 })];
    const orders = [order('fast', 60, '2026-12-20'), order('slow', 2, '2026-11-10'), order('ok', 3, '2026-12-01'), order('move', 6, '2026-12-10')];
    const r = buildStockReport({ products, orders, docs: [], today: TODAY }); const f = (id: string) => [...r.attention, ...r.slow, ...r.movers].find(x => x.id === id)?.flags;
    expect(f('out')).toContain('out'); expect(f('low')).toContain('low'); expect(f('move')).toContain('move'); expect(f('fast')).toContain('reorder');
    expect(r.slow.find(x => x.id === 'slow')!.flags).toContain('slow'); expect(r.slow.find(x => x.id === 'dead')!.flags).toContain('dead');
    expect(r.attention.find(x => x.id === 'ok')).toBeUndefined();
  });
  it('suggests moving no more than the warehouse holds', () => { const r = buildStockReport({ products: [P('m', { stock: 1, warehouseStock: 4 })], orders: [order('m', 30, '2026-12-20')], docs: [], today: TODAY }); expect(r.attention[0].moveQty).toBe(4); });
  it('cover days is stock divided by the 30 day pace', () => { const r = buildStockReport({ products: [P('c', { stock: 10 })], orders: [order('c', 30, '2026-12-20')], docs: [], today: TODAY }); expect(r.movers[0].coverDays).toBe(10); });
  it('counts invoices and takes restocked credit notes off', () => {
    const doc = { kind: 'invoice', status: 'sent', issuedAt: '2026-12-15T10:00:00Z', lines: [{ productId: 'd', description: 'd', qty: 10, unitPrice: 100, lineTotal: 1000 }], credits: [{ at: '2026-12-16T10:00:00Z', restock: true, lines: [{ index: 0, qty: 4, unitPrice: 100 }] }] } as unknown as Doc;
    const r = buildStockReport({ products: [P('d', { stock: 50 })], orders: [], docs: [doc], today: TODAY }); expect(r.movers[0].sold30).toBe(6);
  });
  it('totals stock value by location at cost', () => { const r = buildStockReport({ products: [P('v', { stock: 10, warehouseStock: 5, costPrice: 20 })], orders: [], docs: [], today: TODAY }); expect(r.summary.showroomCost).toBe(200); expect(r.summary.warehouseCost).toBe(100); expect(r.summary.costValue).toBe(300); });
  it('ignores products that are not tracked or not available', () => { const r = buildStockReport({ products: [P('n', { trackStock: false }), P('u', { available: false })], orders: [], docs: [], today: TODAY }); expect(r.summary.items).toBe(0); });
});
