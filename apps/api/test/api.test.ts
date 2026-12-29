import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { devVerifier } from '../src/auth';

const mgr = 'Bearer dev:m1:Mary:manager:biz1', kofi = 'Bearer dev:k1:Kofi Asante:attendant:biz1', ama = 'Bearer dev:a1:Ama Boateng:attendant:biz1';
const other = 'Bearer dev:x1:Eve:manager:biz2';
let app: ReturnType<typeof createApp>; let bread: string, beer: string, loose: string;

beforeEach(async () => {
  app = createApp(new MemoryRepo(), devVerifier);
  const mk = async (b: object) => (await request(app).post('/products').set('Authorization', mgr).send(b)).body.id as string;
  bread = await mk({ name: 'Bread', category: 'Food', price: 12, costPrice: 8, stock: 10 });
  beer = await mk({ name: 'Club Beer', category: 'Drinks', price: 15, costPrice: 9, stock: 2 });
  loose = await mk({ name: 'Service', category: 'Other', price: 20, trackStock: false });
});
const order = (auth: string, ref: string, items: object[], extra = {}) => request(app).post('/orders').set('Authorization', auth).send({ clientRef: ref, kind: 'counter', items, ...extra });

describe('auth and roles', () => {
  it('rejects unauthenticated', async () => { expect((await request(app).get('/products')).status).toBe(401); });
  it('attendant cannot create products or view reports', async () => {
    expect((await request(app).post('/products').set('Authorization', kofi).send({ name: 'x', category: 'y', price: 1 })).status).toBe(403);
    expect((await request(app).get('/reports/attendants').set('Authorization', kofi)).status).toBe(403);
  });
  it('isolates businesses', async () => { expect((await request(app).get('/products').set('Authorization', other)).body).toEqual([]); });
});

describe('orders and inventory', () => {
  it('computes total server-side, records attendant from session, decrements stock', async () => {
    const r = await order(kofi, 'ref-0001', [{ productId: bread, qty: 2 }, { productId: loose, qty: 1 }], { attendantId: 'spoofed', total: 1 });
    expect(r.status).toBe(201); expect(r.body.total).toBe(44); expect(r.body.attendantId).toBe('k1'); expect(r.body.attendantName).toBe('Kofi Asante');
    const p = (await request(app).get('/products').set('Authorization', mgr)).body.find((x: any) => x.id === bread);
    expect(p.stock).toBe(8); expect(p.costPrice).toBe(8);
  });
  it('is idempotent on clientRef (offline replay) and does not double-decrement', async () => {
    const a = await order(kofi, 'ref-0002', [{ productId: bread, qty: 3 }]); const b = await order(kofi, 'ref-0002', [{ productId: bread, qty: 3 }]);
    expect(b.status).toBe(200); expect(b.body.id).toBe(a.body.id);
    expect((await request(app).get('/products').set('Authorization', mgr)).body.find((x: any) => x.id === bread).stock).toBe(7);
  });
  it('refuses insufficient stock without changing anything', async () => {
    const r = await order(kofi, 'ref-0003', [{ productId: bread, qty: 1 }, { productId: beer, qty: 3 }]);
    expect(r.status).toBe(409); expect(r.body.error).toBe('insufficient_stock');
    expect((await request(app).get('/products').set('Authorization', mgr)).body.find((x: any) => x.id === bread).stock).toBe(10);
  });
});

describe('payments', () => {
  it('cash over-tender gives change and marks paid; log is append-only and idempotent', async () => {
    const o = (await order(kofi, 'ref-0004', [{ productId: bread, qty: 2 }, { productId: beer, qty: 1 }])).body;   // 39
    const pay = () => request(app).post(`/orders/${o.id}/payments`).set('Authorization', kofi).send({ clientRef: 'pay-0001', method: 'cash', amount: 50 });
    const r = await pay(); expect(r.status).toBe(201); expect(r.body.change).toBe(11); expect(r.body.entry.amount).toBe(39);
    expect((await pay()).status).toBe(200);
    const pays = (await request(app).get('/orders').set('Authorization', mgr)).body.find((x: any) => x.id === o.id);
    expect(pays.status).toBe('paid');
  });
  it('blocks card overpayment; only managers refund', async () => {
    const o = (await order(kofi, 'ref-0005', [{ productId: bread, qty: 1 }])).body;
    expect((await request(app).post(`/orders/${o.id}/payments`).set('Authorization', kofi).send({ clientRef: 'pay-0002', method: 'card', amount: 99, reference: 'APPR1234' })).status).toBe(409);
    expect((await request(app).post(`/orders/${o.id}/refunds`).set('Authorization', kofi).send({ clientRef: 'ref-pay-3', method: 'cash', amount: 5 })).status).toBe(403);
    expect((await request(app).post(`/orders/${o.id}/refunds`).set('Authorization', mgr).send({ clientRef: 'ref-pay-3', method: 'cash', amount: 5 })).status).toBe(201);
  });
});

describe('table orders, voids and attendant reporting', () => {
  it('follows kitchen flow; attendant cannot void; manager void restores stock and logs issue', async () => {
    const o = (await request(app).post('/orders').set('Authorization', ama).send({ clientRef: 'ref-0006', kind: 'table', table: 'T3', items: [{ productId: bread, qty: 2 }] })).body;
    expect(o.status).toBe('new');
    expect((await request(app).post(`/orders/${o.id}/status`).set('Authorization', ama).send({ status: 'void' })).status).toBe(403);
    expect((await request(app).post(`/orders/${o.id}/status`).set('Authorization', mgr).send({ status: 'served' })).status).toBe(409);
    expect((await request(app).post(`/orders/${o.id}/status`).set('Authorization', mgr).send({ status: 'void' })).status).toBe(200);
    expect((await request(app).get('/products').set('Authorization', mgr)).body.find((x: any) => x.id === bread).stock).toBe(10);
  });
  it('reports per-attendant performance', async () => {
    await order(kofi, 'ref-0007', [{ productId: bread, qty: 1 }]); await order(kofi, 'ref-0008', [{ productId: bread, qty: 2 }]); await order(ama, 'ref-0009', [{ productId: bread, qty: 1 }]);
    const rep = (await request(app).get('/reports/attendants').set('Authorization', mgr)).body;
    const k = rep.find((x: any) => x.attendantId === 'k1'); expect(k.orders).toBe(2); expect(k.revenue).toBe(36); expect(k.avgTicket).toBe(18);
  });
  it('flags table orders stuck over 30 minutes', async () => {
    let t = new Date('2026-11-18T12:00:00Z'); const a2 = createApp(new MemoryRepo(), devVerifier, { now: () => t });
    const p = (await request(a2).post('/products').set('Authorization', mgr).send({ name: 'Tilapia', category: 'Mains', price: 55, stock: 5 })).body;
    await request(a2).post('/orders').set('Authorization', ama).send({ clientRef: 'ref-0010', kind: 'table', table: 'T7', items: [{ productId: p.id, qty: 1 }] });
    t = new Date('2026-11-18T12:32:00Z');
    expect((await request(a2).get('/reports/delays').set('Authorization', mgr)).body).toHaveLength(1);
  });
});
