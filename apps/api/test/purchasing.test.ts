import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { devVerifier } from '../src/auth';

const T = (uid: string, role: string) => `Bearer dev:${uid}:${uid}:${role}:tiles`;
const owner = T('o1', 'owner'), mgr = T('m1', 'manager'), att = T('a1', 'attendant');
let app: ReturnType<typeof createApp>; let tile: any; let sup: any;
const call = (m: 'get' | 'post' | 'put' | 'patch', path: string, who: string, body?: object) => { const r = request(app)[m](path).set('Authorization', who); return body ? r.send(body) : r; };
const po = (lines = [{ productId: tile.id, qty: 100, unitCost: 130 }], extra: object = {}) => call('post', '/purchase-orders', mgr, { supplierId: sup.id, lines, ...extra });

beforeEach(async () => {
  app = createApp(new MemoryRepo(), devVerifier);
  await call('put', '/business', owner, { name: 'Tile Hub', type: 'showroom' });
  tile = (await call('post', '/products', owner, { name: 'Tile', category: 'Tiles', unit: 'box', price: 185, costPrice: 120, stock: 10, warehouseStock: 30 })).body;
  sup = (await call('post', '/suppliers', mgr, { name: 'Ceramica Ltd', phone: '0301234567' })).body;
});

describe('suppliers', () => {
  it('are added, edited and hidden from attendants and other businesses', async () => {
    expect((await call('patch', `/suppliers/${sup.id}`, mgr, { contact: 'Mr Boateng' })).body).toMatchObject({ name: 'Ceramica Ltd', contact: 'Mr Boateng' });
    expect((await call('get', '/suppliers', att)).status).toBe(403); expect((await call('get', '/suppliers', 'Bearer dev:z:z:owner:other')).body).toHaveLength(0);
    expect((await call('post', '/suppliers', mgr, { name: '' })).status).toBe(400);
  });
});

describe('purchase orders', () => {
  it('prices lines, adds freight, numbers PO-0001, and touches no stock until goods arrive', async () => {
    const r = await po([{ productId: tile.id, qty: 100, unitCost: 130 }, { description: 'Adhesive 25kg', qty: 10, unitCost: 45.5 } as any], { otherCharges: 300 });
    expect(r.status).toBe(201); expect(r.body).toMatchObject({ number: 'PO-0001', status: 'ordered', total: 13755, balance: 13755, supplierName: 'Ceramica Ltd' });
    expect((await call('get', '/products', owner)).body[0]).toMatchObject({ stock: 10, warehouseStock: 30 });
  });
  it('rejects unknown supplier/product and lines without a description', async () => {
    expect((await call('post', '/purchase-orders', mgr, { supplierId: 'nope', lines: [{ productId: tile.id, qty: 1, unitCost: 1 }] })).body.error).toBe('supplier_not_found');
    expect((await po([{ productId: 'nope', qty: 1, unitCost: 1 }])).body.error).toBe('unknown_product');
    expect((await po([{ qty: 1, unitCost: 1 } as any])).body.error).toBe('line_needs_price_and_description');
  });
  it('receiving adds to the warehouse, re-averages cost, logs a move, and supports part deliveries', async () => {
    const p = (await po()).body;
    const a = await call('post', `/purchase-orders/${p.id}/receive`, mgr, { lines: [{ index: 0, qty: 60 }] }); expect(a.body).toMatchObject({ status: 'part_received' });
    expect((await call('get', '/products', owner)).body[0]).toMatchObject({ warehouseStock: 90, stock: 10, costPrice: 126 });   // (40 on hand x 120 + 60 x 130) / 100
    const b = await call('post', `/purchase-orders/${p.id}/receive`, mgr, { lines: [{ index: 0, qty: 40 }], location: 'showroom' }); expect(b.body.status).toBe('received');
    expect((await call('get', '/products', owner)).body[0]).toMatchObject({ warehouseStock: 90, stock: 50 });
    expect((await call('get', `/products/${tile.id}/moves`, owner)).body.filter((m: any) => m.kind === 'receive')).toHaveLength(2);
    expect((await call('post', `/purchase-orders/${p.id}/receive`, mgr, { lines: [{ index: 0, qty: 1 }] })).body.error).toBe('not_receivable');
  });
  it('cannot receive more than ordered; a retried delivery is not counted twice', async () => {
    const p = (await po()).body;
    expect((await call('post', `/purchase-orders/${p.id}/receive`, mgr, { lines: [{ index: 0, qty: 101 }] })).body).toMatchObject({ error: 'receive_exceeds_order', left: 100 });
    const body = { clientRef: 'recv-12345678', lines: [{ index: 0, qty: 10 }] }; await call('post', `/purchase-orders/${p.id}/receive`, mgr, body); await call('post', `/purchase-orders/${p.id}/receive`, mgr, body);
    expect((await call('get', '/products', owner)).body[0].warehouseStock).toBe(40);
  });
  it('a shop without a warehouse receives into the shop stock', async () => {
    await call('put', '/business', owner, { name: 'Tile Hub', type: 'shop' }); const p = (await po()).body;
    await call('post', `/purchase-orders/${p.id}/receive`, mgr, { lines: [{ index: 0, qty: 5 }], location: 'warehouse' }); expect((await call('get', '/products', owner)).body[0]).toMatchObject({ stock: 15, warehouseStock: 30 });
  });
});

describe('paying suppliers and cancelling', () => {
  it('only the owner pays; part payments reduce the balance; overpaying and missing references are refused', async () => {
    const p = (await po()).body;   // 13,000
    expect((await call('post', `/purchase-orders/${p.id}/payments`, mgr, { amount: 100, method: 'cash' })).status).toBe(403);
    expect((await call('post', `/purchase-orders/${p.id}/payments`, owner, { amount: 5000, method: 'cash' })).body).toMatchObject({ paid: 5000, balance: 8000 });
    expect((await call('post', `/purchase-orders/${p.id}/payments`, owner, { amount: 9000, method: 'cash' })).body).toMatchObject({ error: 'overpayment', due: 8000 });
    expect((await call('post', `/purchase-orders/${p.id}/payments`, owner, { amount: 8000, method: 'momo' })).body.error).toBe('reference_required');
    const ref = { clientRef: 'pay-12345678', amount: 8000, method: 'momo', reference: 'MP778899' }; await call('post', `/purchase-orders/${p.id}/payments`, owner, ref);
    expect((await call('post', `/purchase-orders/${p.id}/payments`, owner, ref)).body).toMatchObject({ balance: 0, paid: 13000 });
  });
  it('can be cancelled only before anything is received or paid', async () => {
    const a = (await po()).body; expect((await call('post', `/purchase-orders/${a.id}/cancel`, mgr)).body.status).toBe('cancelled');
    const b = (await po()).body; await call('post', `/purchase-orders/${b.id}/receive`, mgr, { lines: [{ index: 0, qty: 1 }] }); expect((await call('post', `/purchase-orders/${b.id}/cancel`, mgr)).body.error).toBe('po_has_activity');
    const c = (await po()).body; await call('post', `/purchase-orders/${c.id}/payments`, owner, { amount: 1, method: 'cash' }); expect((await call('post', `/purchase-orders/${c.id}/cancel`, mgr)).body.error).toBe('po_has_activity');
  });
});

describe('foreign sourcing', () => {
  it('converts at the rate, spreads freight and duty, and costs stock at the landed price', async () => {
    const sup = (await call('post', '/suppliers', owner, { name: 'Foshan Tiles Ltd' })).body;
    const prod = (await call('post', '/products', owner, { name: 'Porcelain', category: 'Tiles', unit: 'box', price: 400, costPrice: 0, stock: 0, warehouseStock: 0 })).body;
    const po = await call('post', '/purchase-orders', owner, { supplierId: sup.id, sourcing: 'foreign', currency: 'USD', fxRate: 15, freight: 1500, duty: 750, clearing: 750, shipRef: 'BL-8841', lines: [{ productId: prod.id, qty: 100, unitCost: 10 }] });
    expect(po.status).toBe(201); expect(po.body).toMatchObject({ sourcing: 'foreign', total: 18000, foreign: { currency: 'USD', fxRate: 15 } }); expect(po.body.lines[0]).toMatchObject({ unitCost: 10, lineTotal: 15000, unitLanded: 180 });
    await call('post', `/purchase-orders/${po.body.id}/receive`, owner, { lines: [{ index: 0, qty: 100 }], location: 'warehouse' });
    expect((await call('get', '/products', owner)).body.find((x: any) => x.id === prod.id)).toMatchObject({ warehouseStock: 100, costPrice: 180 });
  });
  it('a foreign order needs a currency and a rate; local stays as before', async () => {
    const sup = (await call('post', '/suppliers', owner, { name: 'S' })).body;
    expect((await call('post', '/purchase-orders', owner, { supplierId: sup.id, sourcing: 'foreign', lines: [{ description: 'x', qty: 1, unitCost: 1 }] })).status).toBe(400);
    const l = await call('post', '/purchase-orders', owner, { supplierId: sup.id, lines: [{ description: 'x', qty: 2, unitCost: 5 }], otherCharges: 10 }); expect(l.body).toMatchObject({ sourcing: 'local', total: 20 }); expect(l.body.lines[0].unitLanded).toBe(10);
  });
});
