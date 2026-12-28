import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { devVerifier } from '../src/auth';

const T = (uid: string, role: string) => `Bearer dev:${uid}:${uid}:${role}:tiles`;
const owner = T('o1', 'owner'), att = T('a1', 'attendant'), kit = T('k1', 'kitchen');
let app: ReturnType<typeof createApp>; let tile: any; let cust: any;
const call = (m: 'get' | 'post' | 'put', path: string, who: string, body?: object) => { const r = request(app)[m](path).set('Authorization', who); return body ? r.send(body) : r; };

beforeEach(async () => {
  const repo = new MemoryRepo(); app = createApp(repo, devVerifier);
  await repo.saveStaff('tiles', { uid: 'a1', name: 'a1', email: 'a1@x.com', role: 'attendant', disabled: false, grants: ['invoicing'], createdAt: '2026-01-01T00:00:00Z' });   // an attendant management has allowed to invoice
  await call('put', '/business', owner, { name: 'Tile Hub', type: 'showroom', taxes: [{ name: 'VAT', rate: 15 }], tin: 'C0012345678' });
  tile = (await call('post', '/products', owner, { name: 'Marble Tile', category: 'Tiles', unit: 'box', m2PerBox: 1.44, price: 185, stock: 10, warehouseStock: 50 })).body;
  cust = (await call('post', '/customers', owner, { name: 'Accra Builders', phone: '0245550101' })).body;
});
const quote = (lines = [{ productId: tile.id, qty: 4 }]) => call('post', '/documents', att, { kind: 'quote', customerId: cust.id, lines });

describe('quotes', () => {
  it('prices from the catalogue, adds the business taxes, numbers sequentially, and leaves stock alone', async () => {
    const q = await quote(); expect(q.status).toBe(201);
    expect(q.body).toMatchObject({ number: 'QTE-0001', status: 'open', subtotal: 740, total: 851, balance: 851, customerName: 'Accra Builders' }); expect(q.body.taxes).toEqual([{ name: 'VAT', rate: 15, amount: 111 }]);
    expect((await quote()).body.number).toBe('QTE-0002');
    expect((await call('get', '/products', owner)).body[0].stock).toBe(10);
  });
  it('allows free-text lines such as delivery or installation', async () => {
    const q = await quote([{ productId: tile.id, qty: 1 }, { description: 'Installation', qty: 1, unitPrice: 300 } as any]); expect(q.body.subtotal).toBe(485);
    expect((await quote([{ description: 'Mystery', qty: 1 } as any])).body.error).toBe('line_needs_price_and_description');
  });
  it('rejects unknown customers and products; kitchen staff cannot create', async () => {
    expect((await call('post', '/documents', att, { kind: 'quote', customerId: 'nope', lines: [{ productId: tile.id, qty: 1 }] })).body.error).toBe('customer_not_found');
    expect((await quote([{ productId: 'nope', qty: 1 }])).body.error).toBe('unknown_product');
    expect((await call('post', '/documents', kit, { kind: 'quote', customerId: cust.id, lines: [{ productId: tile.id, qty: 1 }] })).status).toBe(403);
  });
});

describe('invoices, deposits and balances', () => {
  it('converting a quote makes an invoice at the quoted price, takes stock, and closes the quote', async () => {
    const q = (await quote()).body;
    const inv = await call('post', `/documents/${q.id}/convert`, att); expect(inv.status).toBe(201); expect(inv.body).toMatchObject({ number: 'INV-0001', kind: 'invoice', status: 'unpaid', total: 851, quoteId: q.id });
    expect((await call('get', `/documents/${q.id}`, att)).body).toMatchObject({ status: 'accepted', invoiceId: inv.body.id });
    expect((await call('get', '/products', owner)).body[0].stock).toBe(6);
    expect((await call('post', `/documents/${q.id}/convert`, att)).body.error).toBe('not_convertible');
  });
  it('refuses to invoice more than the showroom holds', async () => {
    const r = await call('post', '/documents', att, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty: 11 }] }); expect(r.status).toBe(409); expect(r.body).toMatchObject({ error: 'insufficient_stock', stock: 10 });
  });
  it('deposit then balance: status moves unpaid → part_paid → paid; overpayment and extra payments refused', async () => {
    const inv = (await call('post', `/documents/${(await quote()).body.id}/convert`, att)).body;
    const d = await call('post', `/documents/${inv.id}/payments`, att, { amount: 400, method: 'cash' }); expect(d.body).toMatchObject({ status: 'part_paid', paid: 400, balance: 451 });
    expect((await call('post', `/documents/${inv.id}/payments`, att, { amount: 500, method: 'cash' })).body).toMatchObject({ error: 'overpayment', due: 451 });
    expect((await call('post', `/documents/${inv.id}/payments`, att, { amount: 451, method: 'momo' })).body.error).toBe('reference_required');
    const f = await call('post', `/documents/${inv.id}/payments`, att, { amount: 451, method: 'momo', reference: 'MP123456' }); expect(f.body).toMatchObject({ status: 'paid', balance: 0 }); expect(f.body.payments).toHaveLength(2);
    expect((await call('post', `/documents/${inv.id}/payments`, att, { amount: 1, method: 'cash' })).body.error).toBe('not_payable');
  });
  it('a retried payment with the same clientRef is not counted twice', async () => {
    const inv = (await call('post', '/documents', att, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty: 1 }] })).body;
    const pay = { clientRef: 'pay-12345678', amount: 100, method: 'cash' };
    await call('post', `/documents/${inv.id}/payments`, att, pay); await call('post', `/documents/${inv.id}/payments`, att, pay);
    expect((await call('get', `/documents/${inv.id}`, att)).body.paid).toBe(100);
  });
  it('voiding an unpaid invoice returns stock; paid invoices cannot be voided; attendants cannot void', async () => {
    const inv = (await call('post', '/documents', att, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty: 3 }] })).body;
    expect((await call('post', `/documents/${inv.id}/void`, att)).status).toBe(403);
    expect((await call('post', `/documents/${inv.id}/void`, owner)).body.status).toBe('void'); expect((await call('get', '/products', owner)).body[0].stock).toBe(10);
    const inv2 = (await call('post', '/documents', att, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty: 1 }] })).body;
    await call('post', `/documents/${inv2.id}/payments`, att, { amount: 10, method: 'cash' });
    expect((await call('post', `/documents/${inv2.id}/void`, owner)).body.error).toBe('has_payments');
  });
  it('lists filter by kind and status; businesses cannot see each other', async () => {
    await quote(); await call('post', '/documents', att, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty: 1 }] });
    expect((await call('get', '/documents?kind=invoice', att)).body).toHaveLength(1); expect((await call('get', '/documents?status=open', att)).body).toHaveLength(1);
    expect((await call('get', '/documents', 'Bearer dev:z:z:owner:other')).body).toHaveLength(0);
  });
});

describe('returns, credit notes and refunds', () => {
  const paidInvoice = async (qty = 4, pay = 851) => {
    const inv = (await call('post', '/documents', att, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty }] })).body;
    await call('post', `/documents/${inv.id}/payments`, att, { amount: pay, method: 'cash' }); return inv;
  };
  it('credit note for 1 of 4 boxes: amount includes VAT, stock returns, refundable shows what was overpaid', async () => {
    const inv = await paidInvoice();
    const c = await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 1 }], restock: true, reason: 'wrong shade' });
    expect(c.status).toBe(201); expect(c.body.credits[0]).toMatchObject({ number: 'CRN-0001', amount: 212.75, restock: true }); expect(c.body).toMatchObject({ credited: 212.75, refundable: 212.75, balance: 0, status: 'paid' });
    expect((await call('get', '/products', owner)).body[0].stock).toBe(7);   // 10 - 4 + 1
  });
  it('damaged goods are not restocked', async () => {
    const inv = await paidInvoice(); await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 2 }], restock: false });
    expect((await call('get', '/products', owner)).body[0].stock).toBe(6);
  });
  it('cannot credit more than was sold, in total; attendants cannot credit', async () => {
    const inv = await paidInvoice(); expect((await call('post', `/documents/${inv.id}/credits`, att, { lines: [{ index: 0, qty: 1 }], restock: true })).status).toBe(403);
    await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 3 }], restock: true });
    const r = await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 2 }], restock: true }); expect(r.body).toMatchObject({ error: 'credit_exceeds_invoice', left: 1 });
    expect((await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 9, qty: 1 }], restock: true })).body.error).toBe('bad_credit_line');
  });
  it('refund is limited to the overpaid amount, is retry-safe, and settles the invoice', async () => {
    const inv = await paidInvoice(); await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 1 }], restock: true });
    expect((await call('post', `/documents/${inv.id}/refunds`, owner, { amount: 300, method: 'cash' })).body).toMatchObject({ error: 'refund_exceeds_credit', refundable: 212.75 });
    expect((await call('post', `/documents/${inv.id}/refunds`, att, { amount: 10, method: 'cash' })).status).toBe(403);
    const ref = { clientRef: 'refund-12345678', amount: 212.75, method: 'momo', reference: 'MP5551234' };
    await call('post', `/documents/${inv.id}/refunds`, owner, ref); const again = await call('post', `/documents/${inv.id}/refunds`, owner, ref);
    expect(again.body).toMatchObject({ paid: 638.25, refundable: 0, status: 'paid' }); expect(again.body.refunds).toHaveLength(1);
  });
  it('credit for an unpaid invoice just lowers the balance; credit for everything marks it credited', async () => {
    const inv = (await call('post', '/documents', att, { kind: 'invoice', customerId: cust.id, lines: [{ productId: tile.id, qty: 2 }] })).body;
    expect((await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 1 }], restock: true })).body).toMatchObject({ balance: 212.75, status: 'unpaid' });
    expect((await call('post', `/documents/${inv.id}/credits`, owner, { lines: [{ index: 0, qty: 1 }], restock: true })).body).toMatchObject({ balance: 0, status: 'credited' });
    expect((await call('post', `/documents/${inv.id}/payments`, att, { amount: 1, method: 'cash' })).body.error).toBe('not_payable');
  });
});

describe('who may create quotes and invoices', () => {
  const plain = T('a2', 'attendant'), mgr = T('m1', 'manager');
  it('management can; an attendant cannot unless management grants it', async () => {
    expect((await call('post', '/documents', mgr, { kind: 'quote', customerId: cust.id, lines: [{ productId: tile.id, qty: 1 }] })).status).toBe(201);
    expect((await call('post', '/documents', plain, { kind: 'quote', customerId: cust.id, lines: [{ productId: tile.id, qty: 1 }] })).status).toBe(403);
    expect((await call('get', '/documents', plain)).status).toBe(403);
  });
  it('a manager can switch invoicing on and off for an attendant, and it takes effect straight away', async () => {
    const repo = new MemoryRepo(); app = createApp(repo, devVerifier); await call('put', '/business', owner, { name: 'Tile Hub', type: 'showroom' });
    await repo.saveStaff('tiles', { uid: 'a2', name: 'Ama', email: 'a2@x.com', role: 'attendant', disabled: false, createdAt: '2026-01-01T00:00:00Z' });
    expect((await call('get', '/documents', plain)).status).toBe(403);
    expect((await call('put', '/staff/a2/grants', mgr, { grants: ['invoicing'] })).body.grants).toEqual(['invoicing']); expect((await call('get', '/documents', plain)).status).toBe(200);
    expect((await call('get', '/business', plain)).body.grants).toEqual(['invoicing']);
    await call('put', '/staff/a2/grants', mgr, { grants: [] }); expect((await call('get', '/documents', plain)).status).toBe(403);
  });
  it('a granted attendant still cannot void, credit or refund; others cannot grant', async () => {
    expect((await call('post', '/documents/x/void', att)).status).toBe(403); expect((await call('post', '/documents/x/credits', att, {})).status).toBe(403);
    expect((await call('put', '/staff/a1/grants', att, { grants: ['invoicing'] })).status).toBe(403); expect((await call('put', '/staff/a1/grants', kit, { grants: [] })).status).toBe(403);
  });
  it('grants apply only to attendants', async () => {
    const repo = new MemoryRepo(); app = createApp(repo, devVerifier); await call('put', '/business', owner, { name: 'Tile Hub', type: 'showroom' });
    await repo.saveStaff('tiles', { uid: 'm1', name: 'Kojo', email: 'm@x.com', role: 'manager', disabled: false, createdAt: '2026-01-01T00:00:00Z' });
    expect((await call('put', '/staff/m1/grants', owner, { grants: ['invoicing'] })).body.error).toBe('grants_only_for_attendants');
  });
});

describe('quotes in another currency and with delivery details', () => {
  it('stores GHS, keeps the foreign price, and carries delivery address, code and fx to the invoice', async () => {
    
    const q = await call('post', '/documents', owner, { kind: 'quote', customerId: cust.id, currency: 'USD', fxRate: 12.5, deliveryAddress: 'Site 4, Tema', lines: [{ description: 'Steel sink', qty: 2, unitPrice: 366.66 }] });
    expect(q.status).toBe(201); expect(q.body.fx).toEqual({ currency: 'USD', rate: 12.5 }); expect(q.body.deliveryAddress).toBe('Site 4, Tema');
    expect(q.body.lines[0]).toMatchObject({ unitPrice: 4583.25, unitPriceForeign: 366.66, lineTotal: 9166.5 });
    const inv = await call('post', `/documents/${q.body.id}/convert`, owner); expect(inv.body.fx.rate).toBe(12.5); expect(inv.body.deliveryAddress).toBe('Site 4, Tema');
  });
  it('a currency needs a rate', async () => { expect((await call('post', '/documents', owner, { kind: 'quote', customerId: cust.id, currency: 'USD', lines: [{ description: 'x', qty: 1, unitPrice: 1 }] })).status).toBe(400); });
});
describe('sourcing tag', () => {
  it('receiving a foreign order tags the product as foreign', async () => {
    const sup = (await call('post', '/suppliers', owner, { name: 'Shenzhen Co', sourcing: 'foreign' })).body; expect(sup.sourcing).toBe('foreign');
    const po = (await call('post', '/purchase-orders', owner, { supplierId: sup.id, sourcing: 'foreign', currency: 'USD', fxRate: 15, lines: [{ productId: tile.id, qty: 10, unitCost: 5 }] })).body;
    await call('post', `/purchase-orders/${po.id}/receive`, owner, { clientRef: 'abcdefgh1', location: 'warehouse', lines: [{ index: 0, qty: 10 }] });
    const list = (await call('get', '/products', owner)).body; expect(list.find((p: any) => p.id === tile.id).sourcing).toBe('foreign');
  });
});
