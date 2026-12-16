import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { MemoryAuthAdmin } from '../src/auth-admin';
import { devIdentity, devVerifier } from '../src/auth';

const T = (uid: string, role: string) => `Bearer dev:${uid}:${uid}:${role}:tiles`;
const owner = T('o1', 'owner'), mgr = T('m1', 'manager'), kwesi = T('a1', 'attendant'), ama = T('a2', 'attendant');
let app: ReturnType<typeof createApp>; let cust: any; let inv: any;
const call = (m: 'get' | 'post' | 'put' | 'patch', path: string, who: string, body?: object) => { const r = request(app)[m](path).set('Authorization', who); return body ? r.send(body) : r; };
const job = (extra: object = {}) => call('post', '/jobs', mgr, { type: 'both', customerId: cust.id, invoiceId: inv.id, scheduledFor: '2026-12-20', assigneeUid: 'a1', ...extra });

beforeEach(async () => {
  const repo = new MemoryRepo(); app = createApp(repo, devVerifier, { authAdmin: new MemoryAuthAdmin(), identity: devIdentity });
  await call('put', '/business', owner, { name: 'Tile Hub', type: 'showroom' });
  await repo.saveStaff('tiles', { uid: 'a1', name: 'Kwesi', email: 'k@x.example', role: 'attendant', disabled: false, createdAt: '' });
  await repo.saveStaff('tiles', { uid: 'a2', name: 'Ama', email: 'a@x.example', role: 'attendant', disabled: false, createdAt: '' });
  await repo.saveStaff('tiles', { uid: 'k9', name: 'Chef', email: 'c@x.example', role: 'kitchen', disabled: false, createdAt: '' });
  await repo.saveStaff('tiles', { uid: 'd1', name: 'Gone', email: 'g@x.example', role: 'attendant', disabled: true, createdAt: '' });
  const tile = (await call('post', '/products', owner, { name: 'Tile', category: 'Tiles', unit: 'box', price: 100, stock: 20 })).body;
  cust = (await call('post', '/customers', owner, { name: 'Accra Builders', address: 'East Legon' })).body;
  inv = (await call('post', '/documents', owner, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty: 5 }] })).body;
});

describe('delivery and installation jobs', () => {
  it('is created from an invoice: copies items, defaults the address from the customer, numbers JOB-0001', async () => {
    const r = await job(); expect(r.status).toBe(201); expect(r.body).toMatchObject({ number: 'JOB-0001', status: 'scheduled', invoiceNumber: inv.number, siteAddress: 'East Legon', assigneeName: 'Kwesi' }); expect(r.body.items[0]).toContain('5 box Tile'); expect(r.body.history[0].status).toBe('created');
    expect((await job()).body.number).toBe('JOB-0002');
  });
  it('needs an address, a real customer and invoice that belongs to them, and an available assignee', async () => {
    const noAddr = (await call('post', '/customers', owner, { name: 'No Address' })).body;
    expect((await call('post', '/jobs', mgr, { type: 'delivery', customerId: noAddr.id, scheduledFor: '2026-12-20' })).body.error).toBe('site_address_required');
    expect((await job({ customerId: 'nope' })).body.error).toBe('customer_not_found');
    expect((await job({ customerId: noAddr.id, siteAddress: 'Tema' })).body.error).toBe('invoice_customer_mismatch');
    expect((await job({ invoiceId: 'nope' })).body.error).toBe('invoice_not_found');
    for (const uid of ['k9', 'd1', 'ghost']) expect((await job({ assigneeUid: uid })).body.error).toBe('assignee_not_available');
    expect((await job({ scheduledFor: '20/12/2026' })).status).toBe(400);
  });
  it('only owners and managers create or edit; attendants only see their own jobs', async () => {
    expect((await call('post', '/jobs', kwesi, { type: 'delivery', customerId: cust.id, scheduledFor: '2026-12-20' })).status).toBe(403);
    const j = (await job()).body; await job({ assigneeUid: 'a2' });
    expect((await call('get', '/jobs', kwesi)).body.map((x: any) => x.id)).toEqual([j.id]); expect((await call('get', '/jobs', mgr)).body).toHaveLength(2);
    expect((await call('get', `/jobs/${j.id}`, ama)).status).toBe(404); expect((await call('patch', `/jobs/${j.id}`, kwesi, { notes: 'x' })).status).toBe(403);
  });
  it('assignee moves it forward to completion with who received the goods; logged in history', async () => {
    const j = (await job()).body;
    expect((await call('post', `/jobs/${j.id}/status`, ama, { status: 'in_progress' })).status).toBe(404);   // not theirs
    expect((await call('post', `/jobs/${j.id}/status`, kwesi, { status: 'done' })).body.error).toBe('bad_transition');   // cannot skip
    await call('post', `/jobs/${j.id}/status`, kwesi, { status: 'in_progress', note: 'left the showroom' });
    const d = (await call('post', `/jobs/${j.id}/status`, kwesi, { status: 'done', receivedBy: 'Mr Mensah', note: 'all 5 boxes fitted' })).body;
    expect(d).toMatchObject({ status: 'done', receivedBy: 'Mr Mensah' }); expect(d.completedAt).toBeTruthy(); expect(d.history.map((h: any) => h.status)).toEqual(['created', 'in_progress', 'done']);
    expect((await call('post', `/jobs/${j.id}/status`, mgr, { status: 'cancelled' })).body.error).toBe('bad_transition');   // closed
    expect((await call('patch', `/jobs/${j.id}`, mgr, { notes: 'late' })).body.error).toBe('job_closed');
  });
  it('only a manager cancels; reschedule and reassign are logged', async () => {
    const j = (await job()).body; expect((await call('post', `/jobs/${j.id}/status`, kwesi, { status: 'cancelled' })).status).toBe(403);
    const p = (await call('patch', `/jobs/${j.id}`, mgr, { scheduledFor: '2026-12-22', assigneeUid: 'a2' })).body; expect(p).toMatchObject({ scheduledFor: '2026-12-22', assigneeName: 'Ama' }); expect(p.history.at(-1).note).toContain('moved to 2026-12-22');
    expect((await call('post', `/jobs/${j.id}/status`, mgr, { status: 'cancelled', note: 'customer postponed' })).body.status).toBe('cancelled');
  });
  it('filters by status and date; businesses are isolated', async () => {
    await job({ scheduledFor: '2026-12-18' }); const b = (await job({ scheduledFor: '2026-12-25' })).body; await call('post', `/jobs/${b.id}/status`, mgr, { status: 'in_progress' });
    expect((await call('get', '/jobs?status=in_progress', mgr)).body).toHaveLength(1); expect((await call('get', '/jobs?from=2026-12-20', mgr)).body).toHaveLength(1); expect((await call('get', '/jobs', 'Bearer dev:z:z:owner:other')).body).toHaveLength(0);
  });
});
