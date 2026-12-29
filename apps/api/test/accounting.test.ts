import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { devVerifier } from '../src/auth';

const T = (uid: string, role: string) => `Bearer dev:${uid}:${uid}:${role}:tiles`;
const owner = T('o1', 'owner'), mgr = T('m1', 'manager'), att = T('a1', 'attendant');
const NOW = new Date('2026-12-16T12:00:00Z'); let app: ReturnType<typeof createApp>;
const call = (m: 'get' | 'post' | 'put' | 'delete', path: string, who: string, body?: object) => { const r = request(app)[m](path).set('Authorization', who); return body ? r.send(body) : r; };
beforeEach(async () => { app = createApp(new MemoryRepo(), devVerifier, { now: () => NOW }); await call('put', '/business', owner, { name: 'Tile Hub', type: 'showroom', taxes: [{ name: 'VAT', rate: 15 }] }); });

describe('expenses', () => {
  const rent = { date: '2026-12-05', category: 'Rent', description: 'December shop rent', amount: 2000, method: 'momo', reference: 'MP123456' };
  it('managers record them; attendants cannot see or add; MoMo needs a reference; no future dates; unknown categories refused', async () => {
    expect((await call('post', '/expenses', mgr, rent)).status).toBe(201);
    expect((await call('post', '/expenses', att, rent)).status).toBe(403); expect((await call('get', '/expenses', att)).status).toBe(403);
    expect((await call('post', '/expenses', mgr, { ...rent, reference: undefined })).body.error).toBe('reference_required');
    expect((await call('post', '/expenses', mgr, { ...rent, date: '2026-12-31' })).body.error).toBe('future_date');
    expect((await call('post', '/expenses', mgr, { ...rent, category: 'Yachts' })).status).toBe(400);
  });
  it('only the owner voids, with a reason; the record stays and drops out of the totals', async () => {
    const e = (await call('post', '/expenses', mgr, rent)).body;
    expect((await call('post', `/expenses/${e.id}/void`, mgr, { reason: 'duplicate' })).status).toBe(403); expect((await call('post', `/expenses/${e.id}/void`, owner, {})).body.error).toBe('reason_required');
    expect((await call('post', `/expenses/${e.id}/void`, owner, { reason: 'duplicate entry' })).body.voidedAt).toBeTruthy();
    expect((await call('get', '/expenses', owner)).body).toHaveLength(1);
    expect((await call('get', '/reports/financial?from=2026-12-01&to=2026-12-31', owner)).body.expenses.total).toBe(0);
  });
});

describe('financial report end to end', () => {
  it('combines invoices, credit notes, POS sales, expenses, supplier debt and stock', async () => {
    const tile = (await call('post', '/products', owner, { name: 'Tile', category: 'Tiles', unit: 'box', price: 185, costPrice: 100, stock: 20, warehouseStock: 10 })).body;
    const c = (await call('post', '/customers', owner, { name: 'Builders' })).body;
    const inv = (await call('post', '/documents', owner, { kind: 'invoice', customerId: c.id, lines: [{ productId: tile.id, qty: 10 }] })).body;   // 1850 + VAT 277.50
    await call('post', `/documents/${inv.id}/payments`, owner, { amount: 1000, method: 'cash' });
    await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 2 }], restock: true });                                       // -370, -55.50 VAT
    await call('post', '/orders', att, { clientRef: 'ref-aaaa1111', kind: 'counter', items: [{ productId: tile.id, qty: 1 }] }).then(async o => call('post', `/orders/${o.body.id}/payments`, att, { clientRef: 'pay-aaaa1111', method: 'cash', amount: 185 }));
    await call('post', '/expenses', mgr, { date: '2026-12-10', category: 'Rent', description: 'rent', amount: 300, method: 'cash' });
    const sup = (await call('post', '/suppliers', mgr, { name: 'Ceramica' })).body; await call('post', '/purchase-orders', mgr, { supplierId: sup.id, lines: [{ productId: tile.id, qty: 10, unitCost: 100 }] });
    const r = (await call('get', '/reports/financial?from=2026-12-01&to=2026-12-31', mgr)).body;
    expect(r.revenue).toMatchObject({ pos: 185, invoices: 1850, credits: 370, net: 1665 }); expect(r.cogs).toBe(1000 + 100 - 200);   // 10 invoiced + 1 POS, 2 returned to stock
    expect(r.netProfit).toBe(1665 - 900 - 300); expect(r.vat).toEqual([{ name: 'VAT', collected: 222 }]);
    expect(r.moneyIn.cash).toBe(1185); expect(r.receivables).toMatchObject({ count: 1 }); expect(r.payables).toEqual({ total: 1000, count: 1 }); expect(r.stock.atCost).toBe((20 - 10 + 2 - 1 + 10) * 100);
    expect((await call('get', '/reports/financial?from=2026-12-31&to=2026-12-01', mgr)).body.error).toBe('bad_period'); expect((await call('get', '/reports/financial?from=2026-12-01&to=2026-12-31', att)).status).toBe(403);
  });
});

describe('dashboard overview', () => {
  it('returns headline numbers for managers and refuses attendants', async () => {
    const tile = (await call('post', '/products', owner, { name: 'Tile', category: 'Tiles', price: 100, stock: 2, lowStockAt: 5 })).body;
    await call('post', '/orders', att, { clientRef: 'ref-bbbb1111', kind: 'counter', items: [{ productId: tile.id, qty: 1 }] }).then(o => call('post', `/orders/${o.body.id}/payments`, att, { clientRef: 'pay-bbbb1111', method: 'cash', amount: 100 }));
    const r = (await call('get', '/reports/overview', mgr)).body; expect(r.today).toMatchObject({ sales: 100, orders: 1 }); expect(r.series).toHaveLength(7); expect(r.lowStock[0]).toMatchObject({ name: 'Tile', stock: 1 });
    expect((await call('get', '/reports/overview', att)).status).toBe(403);
  });
});

describe('stock report', () => {
  it('flags an out-of-stock product and a warehouse move; management only', async () => {
    await call('post', '/products', owner, { name: 'Empty Tile', category: 'Tiles', price: 50, costPrice: 30, stock: 0, warehouseStock: 0, lowStockAt: 3 });
    await call('post', '/products', owner, { name: 'Needs Moving', category: 'Tiles', price: 50, costPrice: 30, stock: 1, warehouseStock: 20, lowStockAt: 3 });
    const r = await call('get', '/reports/stock', mgr); expect(r.status).toBe(200);
    expect(r.body.attention.find((x: any) => x.name === 'Empty Tile').flags).toContain('out'); expect(r.body.attention.find((x: any) => x.name === 'Needs Moving')).toMatchObject({ flags: expect.arrayContaining(['move']), moveQty: expect.any(Number) });
    expect(r.body.summary.warehouseCost).toBe(600);
    expect((await call('get', '/reports/stock', att)).status).toBe(403);
  });
});

describe('bank transfer and cheque', () => {
  it('are accepted as payment methods, need a reference, and show in money received', async () => {
    const p = (await call('post', '/products', owner, { name: 'Cement', category: 'Building', price: 100, stock: 50 })).body;
    const o = (await call('post', '/orders', owner, { clientRef: 'ord-bank-0001', kind: 'counter', items: [{ productId: p.id, qty: 1 }] })).body; expect(o.id).toBeTruthy();
    const no = await call('post', `/orders/${o.id}/payments`, owner, { clientRef: 'pay-bank-0001', method: 'bank', amount: 100 }); expect(no.status).toBe(400);
    const yes = await call('post', `/orders/${o.id}/payments`, owner, { clientRef: 'pay-bank-0002', method: 'bank', amount: 100, reference: 'TRF12345' }); expect(yes.status).toBeLessThan(300);
    const fin = (await call('get', '/reports/financial?from=2026-12-01&to=2026-12-31', owner)).body; expect(fin.moneyIn.bank).toBe(100);
  });
});
