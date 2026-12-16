import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { MemoryAuthAdmin } from '../src/auth-admin';
import { devIdentity, devVerifier } from '../src/auth';

const T = (uid: string, name: string, role: string, biz: string) => `Bearer dev:${uid}:${name}:${role}:${biz}`;
const owner = T('o1', 'Efua', 'owner', 'tiles'), mgr = T('m1', 'Mary', 'manager', 'tiles'), att = T('a1', 'Kwesi', 'attendant', 'tiles'), other = T('x1', 'Eve', 'owner', 'other');
let app: ReturnType<typeof createApp>; let repo: MemoryRepo; let admin: MemoryAuthAdmin;
const call = (m: 'get' | 'post' | 'put' | 'patch', path: string, who: string, body?: object) => { const r = request(app)[m](path).set('Authorization', who); return body ? r.send(body) : r; };
const tile = { name: 'Marble Porcelain Tile', category: 'Tiles', sku: 'TILE-6060-MAT', size: '60x60cm', finish: 'Matt', unit: 'box', m2PerBox: 1.44, price: 185, costPrice: 120, stock: 40, warehouseStock: 300 };

beforeEach(async () => {
  repo = new MemoryRepo(); admin = new MemoryAuthAdmin(); app = createApp(repo, devVerifier, { authAdmin: admin, identity: devIdentity });
  await call('put', '/business', owner, { name: 'Tile Hub', type: 'showroom' });
});

describe('business and signup', () => {
  it('owner sets up a showroom: modules have no kitchen or tables', async () => {
    const r = await call('get', '/business', att); expect(r.body.business.type).toBe('showroom'); expect(r.body.modules).toContain('warehouse'); expect(r.body.modules).not.toContain('kitchen');
  });
  it('only owners can change business details; unknown business gives a clear 404', async () => {
    expect((await call('put', '/business', mgr, { name: 'X Co', type: 'shop' })).status).toBe(403);
    expect((await call('get', '/business', other)).body.error).toBe('business_not_set_up');
  });
  it('signup creates the business, makes the caller owner, and blocks a second signup', async () => {
    const newbie = 'Bearer dev:n1:Nana:none:none';
    const r = await request(app).post('/signup').set('Authorization', newbie).send({ businessName: "Nana's Kitchen & Bar", type: 'restaurant' });
    expect(r.status).toBe(201); expect(r.body.businessId).toMatch(/^nana-s-kitchen-bar-[0-9a-f]{4}$/); expect(r.body.modules).toContain('kitchen');
    expect(admin.users.get('n1')!.claims).toEqual({ role: 'owner', businessId: r.body.businessId });
    expect((await request(app).post('/signup').set('Authorization', T('n1', 'Nana', 'owner', r.body.businessId)).send({ businessName: 'Again', type: 'shop' })).status).toBe(409);
    expect((await request(app).post('/signup').send({ businessName: 'X', type: 'shop' })).status).toBe(401);
  });
});

describe('table orders only for restaurants', () => {
  it('showroom refuses table orders; restaurant accepts them', async () => {
    const p = (await call('post', '/products', owner, { name: 'Door', category: 'Doors', price: 100, stock: 5 })).body;
    expect((await call('post', '/orders', att, { clientRef: 'ref-aaaa1111', kind: 'table', table: 'T1', items: [{ productId: p.id, qty: 1 }] })).body.error).toBe('tables_not_available');
    await call('put', '/business', owner, { name: 'Tile Hub', type: 'restaurant' });
    expect((await call('post', '/orders', att, { clientRef: 'ref-aaaa1112', kind: 'table', table: 'T1', items: [{ productId: p.id, qty: 1 }] })).status).toBe(201);
  });
});

describe('products: variants, tiles, warehouse', () => {
  it('stores tile fields and logs opening stock moves', async () => {
    const r = await call('post', '/products', mgr, tile); expect(r.status).toBe(201); expect(r.body).toMatchObject({ unit: 'box', m2PerBox: 1.44, size: '60x60cm', finish: 'Matt', stock: 40, warehouseStock: 300 });
    const moves = (await call('get', `/products/${r.body.id}/moves`, mgr)).body; expect(moves.map((m: any) => `${m.location}:${m.qty}`).sort()).toEqual(['showroom:40', 'warehouse:300']);
  });
  it('rejects duplicate SKU (any letter case) and m2PerBox on non-box units; attendants cannot add products', async () => {
    await call('post', '/products', mgr, tile);
    expect((await call('post', '/products', mgr, { ...tile, sku: 'tile-6060-mat', finish: 'Glossy' })).body.error).toBe('sku_taken');
    expect((await call('post', '/products', mgr, { ...tile, sku: 'X1', unit: 'each' })).body.error).toBe('m2_needs_box');
    expect((await call('post', '/products', att, tile)).status).toBe(403);
  });
  it('patch logs an adjustment with its reason; transfers move stock and are refused when short', async () => {
    const p = (await call('post', '/products', mgr, tile)).body;
    await call('patch', `/products/${p.id}`, mgr, { stock: 38, reason: 'broken box' });
    expect((await call('get', `/products/${p.id}/moves`, mgr)).body.some((m: any) => m.qty === -2 && m.note === 'broken box')).toBe(true);
    const t = await call('post', `/products/${p.id}/transfer`, mgr, { qty: 20, from: 'warehouse' }); expect(t.body).toMatchObject({ stock: 58, warehouseStock: 280 });
    expect((await call('post', `/products/${p.id}/transfer`, mgr, { qty: 999, from: 'warehouse' })).status).toBe(409);
    expect((await call('post', `/products/${p.id}/transfer`, att, { qty: 1, from: 'warehouse' })).status).toBe(403);
  });
  it('sales deduct from showroom stock only, never the warehouse', async () => {
    const p = (await call('post', '/products', mgr, tile)).body;
    await call('post', '/orders', att, { clientRef: 'ref-bbbb1111', kind: 'counter', items: [{ productId: p.id, qty: 5 }] });
    expect((await call('get', '/products', att)).body[0]).toMatchObject({ stock: 35, warehouseStock: 300 });
  });
});

describe('bulk import', () => {
  const csvRows = [
    { sku: 'TILE-6060-MAT', price: '190', stock: '' },
    { sku: 'TILE-6060-GLS', name: 'Marble Porcelain Tile', category: 'Tiles', unit: 'box', m2_per_box: '1.44', price: '195', stock: '25', warehouse_stock: '180' },
  ];
  it('dry run reports counts without saving; real import creates, updates (blank = unchanged) and logs stock', async () => {
    await call('post', '/products', mgr, tile);
    const dry = await call('post', '/products/import', mgr, { rows: csvRows, dryRun: true }); expect(dry.body).toMatchObject({ creates: 1, updates: 1, errors: [] });
    expect((await call('get', '/products', mgr)).body).toHaveLength(1);
    const r = await call('post', '/products/import', mgr, { rows: csvRows }); expect(r.body).toMatchObject({ created: 1, updated: 1 });
    const all = (await call('get', '/products', mgr)).body; expect(all).toHaveLength(2);
    expect(all.find((p: any) => p.sku === 'TILE-6060-MAT')).toMatchObject({ price: 190, stock: 40, warehouseStock: 300, size: '60x60cm' });
    expect(all.find((p: any) => p.sku === 'TILE-6060-GLS')).toMatchObject({ stock: 25, warehouseStock: 180, m2PerBox: 1.44 });
  });
  it('one bad row blocks the whole import (422) and saves nothing, with row and field in the error', async () => {
    const r = await call('post', '/products/import', mgr, { rows: [csvRows[1], { sku: 'BAD', name: 'n', category: 'c', price: 'free' }], rowNumbers: [2, 3] });
    expect(r.status).toBe(422); expect(r.body.errors).toEqual([{ row: 3, field: 'price', message: expect.stringContaining('price must be') }]);
    expect((await call('get', '/products', mgr)).body).toHaveLength(0);
  });
  it('attendants cannot import; oversized files are refused', async () => {
    expect((await call('post', '/products/import', att, { rows: csvRows })).status).toBe(403);
    expect((await call('post', '/products/import', mgr, { rows: Array.from({ length: 2001 }, (_, i) => ({ sku: 'S' + i })) })).status).toBe(400);
  });
});

describe('customers', () => {
  it('normalises phones, searches by name or number, rejects bad numbers', async () => {
    const c = await call('post', '/customers', att, { name: 'Accra Builders Ltd', kind: 'contractor', phone: '024 555 0101' }); expect(c.body.phone).toBe('+233245550101');
    expect((await call('post', '/customers', att, { name: 'Bad', phone: '123' })).body.error).toBe('bad_phone');
    expect((await call('get', '/customers?q=builders', att)).body).toHaveLength(1); expect((await call('get', '/customers?q=0245550101', att)).body).toHaveLength(1); expect((await call('get', '/customers?q=zzz', att)).body).toHaveLength(0);
    expect((await call('get', '/customers', other)).body).toHaveLength(0);
  });
  it('orders can be attached to a customer; history and totals follow', async () => {
    const c = (await call('post', '/customers', att, { name: 'Ama Serwaa', phone: '0205550102' })).body;
    const p = (await call('post', '/products', mgr, tile)).body;
    const o = await call('post', '/orders', att, { clientRef: 'ref-cccc1111', kind: 'counter', customerId: c.id, items: [{ productId: p.id, qty: 2 }] });
    expect(o.body).toMatchObject({ customerId: c.id, customerName: 'Ama Serwaa', customerPhone: '+233205550102', total: 370 });
    const d = (await call('get', `/customers/${c.id}`, att)).body; expect(d.totals).toEqual({ orders: 1, spent: 370 });
    expect((await call('post', '/orders', att, { clientRef: 'ref-cccc1112', kind: 'counter', customerId: 'nope', items: [{ productId: p.id, qty: 1 }] })).body.error).toBe('customer_not_found');
  });
});

describe('staff', () => {
  it('owner adds staff: account, role claims, reset link; the role is enforced on the next request', async () => {
    const r = await call('post', '/staff', owner, { name: 'Kofi Sales', email: 'Kofi@Tiles.example', role: 'attendant' });
    expect(r.status).toBe(201); expect(r.body.staff).toMatchObject({ email: 'kofi@tiles.example', role: 'attendant', disabled: false }); expect(r.body.resetLink).toContain('kofi%40tiles.example');
    expect(admin.users.get(r.body.staff.uid)!.claims).toEqual({ role: 'attendant', businessId: 'tiles' });
    expect((await call('get', '/staff', owner)).body).toHaveLength(1);
  });
  it('managers can view staff but not add; attendants see nothing', async () => {
    expect((await call('get', '/staff', mgr)).status).toBe(200); expect((await call('post', '/staff', mgr, { name: 'X', email: 'x@y.example', role: 'attendant' })).status).toBe(403); expect((await call('get', '/staff', att)).status).toBe(403);
  });
  it('refuses duplicates, other businesses accounts, and kitchen staff in a showroom', async () => {
    await call('post', '/staff', owner, { name: 'Kofi', email: 'kofi@tiles.example', role: 'attendant' });
    expect((await call('post', '/staff', owner, { name: 'Kofi', email: 'kofi@tiles.example', role: 'manager' })).body.error).toBe('already_staff');
    const u = await admin.create({ email: 'eve@else.example', name: 'Eve' }); await admin.setClaims(u.uid, { role: 'owner', businessId: 'other' });
    expect((await call('post', '/staff', owner, { name: 'Eve', email: 'eve@else.example', role: 'attendant' })).body.error).toBe('email_in_use');
    expect((await call('post', '/staff', owner, { name: 'Chef', email: 'chef@tiles.example', role: 'kitchen' })).body.error).toBe('role_not_available');
  });
  it('change role, disable and re-enable; owner cannot change themselves', async () => {
    const s = (await call('post', '/staff', owner, { name: 'Kofi', email: 'kofi@tiles.example', role: 'attendant' })).body.staff;
    expect((await call('patch', `/staff/${s.uid}`, owner, { role: 'manager' })).body.role).toBe('manager'); expect(admin.users.get(s.uid)!.claims.role).toBe('manager');
    expect((await call('patch', `/staff/${s.uid}`, owner, { disabled: true })).body.disabled).toBe(true); expect(admin.users.get(s.uid)!.disabled).toBe(true);
    expect((await call('patch', `/staff/${s.uid}`, owner, { disabled: false })).body.disabled).toBe(false);
    expect((await call('patch', '/staff/o1', owner, { disabled: true })).body.error).toBe('cannot_change_self');
    expect((await call('post', `/staff/${s.uid}/reset-link`, owner)).body.resetLink).toContain('reset');
  });
});

describe('resilience', () => {
  it('a database failure returns a JSON 500 and the server keeps serving', async () => {
    const bad = new MemoryRepo(); let fail = true; bad.listProducts = async () => { if (fail) throw new Error('boom'); return []; };
    const a = createApp(bad, devVerifier);
    const r1 = await request(a).get('/products').set('Authorization', mgr); expect(r1.status).toBe(500); expect(r1.body).toEqual({ error: 'server_error' });
    fail = false; expect((await request(a).get('/products').set('Authorization', mgr)).status).toBe(200);
    expect((await request(a).get('/nope')).status).toBe(404);
  });
});
