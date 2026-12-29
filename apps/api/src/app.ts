import 'express-async-errors';   // async handlers that throw become 500s instead of crashing the process
import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { orderTotal, toPesewas, fromPesewas, modulesFor, type Customer, type Order, type PaymentEntry, type OrderStatus, PAYMENT_METHODS } from '@limepos/shared';
import type { Repo } from './repo/types';
import { authenticate, authenticateIdentity, devIdentity, require_, type IdentityVerifier, type Verifier } from './auth';
import { MemoryAuthAdmin, type AuthAdmin } from './auth-admin';
import type { Ctx } from './routes/ctx';
import { registerProducts } from './routes/products';
import { registerCustomers } from './routes/customers';
import { registerStaff } from './routes/staff';
import { registerBusiness } from './routes/business';
import { registerDocuments } from './routes/documents';
import { registerJobs } from './routes/jobs';
import { registerPurchasing } from './routes/purchasing';
import { registerAccounting } from './routes/accounting';
import { registerAnnouncements } from './routes/announcements';

const itemSchema = z.object({ productId: z.string(), qty: z.number().int().positive().max(999), note: z.string().max(140).optional() });
const orderSchema = z.object({
  id: z.string().uuid().optional(),   // device-generated so payments can be queued offline against it
  clientRef: z.string().min(8), kind: z.enum(['counter', 'table']), table: z.string().optional(),
  customerPhone: z.string().regex(/^\+?\d{9,15}$/).optional(), customerId: z.string().max(80).optional(), items: z.array(itemSchema).min(1),
});
const paySchema = z.object({ clientRef: z.string().min(8), method: z.enum(PAYMENT_METHODS), amount: z.number().positive(), reference: z.string().optional() });
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  new: ['in_progress', 'void'], in_progress: ['ready', 'void'], ready: ['served', 'void'], served: ['paid'], paid: [], void: [],
};
const DELAY_MINUTES = 30;

export interface AppOptions { platformAdmins?: string[]; now?: () => Date; authAdmin?: AuthAdmin; identity?: IdentityVerifier }
export function createApp(repo: Repo, verifier: Verifier, opts: AppOptions = {}) {
  const now = opts.now ?? (() => new Date());
  const app = express();
  // CORS_ORIGINS=https://app.limepos.net,https://limepos.net  (comma separated). Unset = any origin (dev only).
  const origins = process.env.CORS_ORIGINS?.split(',').map(o => o.trim()).filter(Boolean);
  app.use(cors({ origin: origins?.length ? origins : true })); app.use(express.json({ limit: '256kb' }));
  app.get('/health', (_q, r) => r.json({ ok: true }));
  const auth = authenticate(verifier);

  const identityVerifier = opts.identity ?? devIdentity;
  const ctx: Ctx = { repo, now, auth, authAdmin: opts.authAdmin ?? new MemoryAuthAdmin(), identity: authenticateIdentity(identityVerifier), identityVerifier, platformAdmins: (opts.platformAdmins ?? (process.env.PLATFORM_ADMIN_EMAILS ?? '').split(',')).map(x => x.trim().toLowerCase()).filter(Boolean) };
  registerBusiness(app, ctx); registerProducts(app, ctx); registerCustomers(app, ctx); registerStaff(app, ctx); registerDocuments(app, ctx); registerJobs(app, ctx); registerPurchasing(app, ctx); registerAccounting(app, ctx); registerAnnouncements(app, ctx);

  // ---- orders. attendant is ALWAYS taken from the session, never from the request body.
  app.post('/orders', auth, require_('order:create'), async (q, r) => {
    const s = q.session!; const p = orderSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const dup = await repo.findOrderByClientRef(s.businessId, p.data.clientRef);
    if (dup) return r.status(200).json(dup);                       // idempotent replay from offline outbox
    if (p.data.kind === 'table') {                                   // tables and the kitchen exist only for restaurants
      const biz = await repo.getBusiness(s.businessId);
      if (biz && !modulesFor(biz.type).includes('tables')) return r.status(409).json({ error: 'tables_not_available' });
    }
    let customer: Customer | undefined;
    if (p.data.customerId) { customer = await repo.getCustomer(s.businessId, p.data.customerId); if (!customer) return r.status(409).json({ error: 'customer_not_found' }); }
    const items: Order['items'] = []; const touched: import('@limepos/shared').Product[] = [];
    for (const it of p.data.items) {
      const prod = await repo.getProduct(s.businessId, it.productId);
      if (!prod || !prod.available) return r.status(409).json({ error: 'unavailable', productId: it.productId });
      if (prod.trackStock) {
        if (prod.stock < it.qty) return r.status(409).json({ error: 'insufficient_stock', productId: it.productId, stock: prod.stock });
        prod.stock -= it.qty; touched.push(prod);
      }
      items.push({ productId: prod.id, name: prod.name, qty: it.qty, unitPrice: prod.price, note: it.note });
    }
    const t = now().toISOString();
    const order: Order = {
      id: p.data.id ?? randomUUID(), businessId: s.businessId, kind: p.data.kind, table: p.data.table, customerPhone: p.data.customerPhone ?? customer?.phone, customerId: customer?.id, customerName: customer?.name,
      items, total: orderTotal(items), status: p.data.kind === 'table' ? 'new' : 'served', attendantId: s.uid, attendantName: s.name,
      createdAt: t, sentAt: p.data.kind === 'table' ? t : undefined, modifications: 0, clientRef: p.data.clientRef,
    };
    await repo.saveOrder(s.businessId, order);               // order first: if stock saving fails, a retry finds this order instead of selling twice
    for (const pr of touched) await repo.saveProduct(s.businessId, pr);
    r.status(201).json(order);
  });
  app.get('/orders', auth, async (q, r) => {
    const all = await repo.listOrders(q.session!.businessId);
    r.json(q.session!.role === 'attendant' ? all.filter(o => o.attendantId === q.session!.uid || o.status !== 'paid') : all);
  });
  app.post('/orders/:id/status', auth, require_('order:status'), async (q, r) => {
    const s = q.session!; const to = z.enum(['in_progress', 'ready', 'served', 'paid', 'void']).safeParse(q.body?.status);
    if (!to.success) return r.status(400).json({ error: 'bad_status' });
    const o = await repo.getOrder(s.businessId, q.params.id); if (!o) return r.status(404).json({ error: 'not_found' });
    if (!NEXT[o.status].includes(to.data)) return r.status(409).json({ error: 'bad_transition', from: o.status, to: to.data });
    if (to.data === 'void') {
      if (!['owner', 'manager'].includes(s.role)) return r.status(403).json({ error: 'forbidden', needs: 'order:void' });
      const prods = await Promise.all(o.items.map(i => repo.getProduct(s.businessId, i.productId)));
      for (const [idx, pr] of prods.entries()) if (pr?.trackStock) { pr.stock += o.items[idx].qty; await repo.saveProduct(s.businessId, pr); }
      await repo.addIssue(s.businessId, { id: randomUUID(), orderId: o.id, type: 'void', note: `Voided by ${s.name}`, attendantId: o.attendantId, at: now().toISOString() });
    }
    o.status = to.data; const t = now().toISOString();
    if (to.data === 'ready') o.readyAt = t; if (to.data === 'served') o.servedAt = t; if (to.data === 'paid') o.paidAt = t;
    await repo.saveOrder(s.businessId, o); r.json(o);
  });

  // ---- payments: append-only log. Refunds are separate entries.
  app.post('/orders/:id/payments', auth, require_('payment:record'), async (q, r) => {
    const s = q.session!; const p = paySchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const o = await repo.getOrder(s.businessId, q.params.id); if (!o) return r.status(404).json({ error: 'not_found' });
    if (p.data.method !== 'cash' && (p.data.reference?.length ?? 0) < 4) return r.status(400).json({ error: 'reference_required' });
    const existing = await repo.listPayments(s.businessId, o.id);
    const dup = existing.find(e => e.clientRef === p.data.clientRef); if (dup) return r.status(200).json(dup);
    const paid = existing.reduce((a, e) => a + (e.kind === 'payment' ? 1 : -1) * toPesewas(e.amount), 0);
    const due = toPesewas(o.total) - paid;
    if (toPesewas(p.data.amount) > due && p.data.method !== 'cash') return r.status(409).json({ error: 'overpayment', due: fromPesewas(due) });
    const credited = p.data.method === 'cash' ? Math.min(p.data.amount, fromPesewas(due)) : p.data.amount;   // cash over-tender = change
    const entry: PaymentEntry = { id: randomUUID(), orderId: o.id, kind: 'payment', method: p.data.method, amount: credited, reference: p.data.reference, recordedBy: s.uid, at: now().toISOString(), clientRef: p.data.clientRef };
    await repo.appendPayment(s.businessId, entry);
    if (due - toPesewas(credited) <= 0 && o.status !== 'void') {
      o.status = 'paid'; o.paidAt = entry.at; await repo.saveOrder(s.businessId, o);
    }
    r.status(201).json({ entry, change: p.data.method === 'cash' ? fromPesewas(Math.max(0, toPesewas(p.data.amount) - due)) : 0 });
  });
  app.post('/orders/:id/refunds', auth, require_('payment:refund'), async (q, r) => {
    const s = q.session!; const p = paySchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const dup = (await repo.listPayments(s.businessId, q.params.id)).find(e => e.clientRef === p.data.clientRef); if (dup) return r.status(200).json(dup);
    const entry: PaymentEntry = { id: randomUUID(), orderId: q.params.id, kind: 'refund', method: p.data.method, amount: p.data.amount, reference: p.data.reference, recordedBy: s.uid, at: now().toISOString(), clientRef: p.data.clientRef };
    await repo.appendPayment(s.businessId, entry); r.status(201).json(entry);
  });

  // ---- reports (manager/owner)
  app.get('/reports/attendants', auth, require_('report:view'), async (q, r) => {
    const orders = (await repo.listOrders(q.session!.businessId)).filter(o => o.status !== 'void');
    const issues = await repo.listIssues(q.session!.businessId);
    const by = new Map<string, { attendantId: string; name: string; orders: number; revenue: number; edits: number; issues: number; entrySecs: number[]; cycleMins: number[] }>();
    for (const o of orders) {
      const a = by.get(o.attendantId) ?? { attendantId: o.attendantId, name: o.attendantName, orders: 0, revenue: 0, edits: 0, issues: 0, entrySecs: [], cycleMins: [] };
      a.orders++; a.revenue += toPesewas(o.total); a.edits += o.modifications;
      if (o.paidAt) a.cycleMins.push((Date.parse(o.paidAt) - Date.parse(o.createdAt)) / 60000);
      by.set(o.attendantId, a);
    }
    for (const i of issues) { const a = by.get(i.attendantId); if (a) a.issues++; }
    const avg = (xs: number[]) => xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
    r.json([...by.values()].map(a => ({
      attendantId: a.attendantId, name: a.name, orders: a.orders, revenue: fromPesewas(a.revenue), avgTicket: fromPesewas(Math.round(a.revenue / a.orders)),
      editsPerOrder: +(a.edits / a.orders).toFixed(1), issueRate: +(a.issues / a.orders).toFixed(2), avgCycleMinutes: avg(a.cycleMins),
    })));
  });
  app.get('/reports/delays', auth, require_('report:view'), async (q, r) => {
    const cutoff = now().getTime() - DELAY_MINUTES * 60000;
    r.json((await repo.listOrders(q.session!.businessId)).filter(o => o.kind === 'table' && ['new', 'in_progress'].includes(o.status) && Date.parse(o.sentAt ?? o.createdAt) < cutoff));
  });
  app.use((_q, r) => r.status(404).json({ error: 'not_found' }));
  const onError: ErrorRequestHandler = (err, _q, r, _n) => {
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error('API error:', err);
    r.status(status).json({ error: status === 500 ? 'server_error' : 'bad_request' });
  };
  app.use(onError);
  return app;
}
