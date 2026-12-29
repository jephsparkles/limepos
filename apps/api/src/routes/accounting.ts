import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { EXPENSE_CATEGORIES, buildFinancials, buildOverview, buildStockReport, type Expense, PAYMENT_METHODS } from '@limepos/shared';
import { require_ } from '../auth';
import type { Ctx } from './ctx';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const expenseSchema = z.object({ date, category: z.enum(EXPENSE_CATEGORIES), description: z.string().trim().min(1).max(200), amount: z.number().positive().max(100_000_000), method: z.enum(PAYMENT_METHODS), reference: z.string().trim().max(80).optional() });
const periodSchema = z.object({ from: date, to: date });

export function registerAccounting(app: Express, { repo, now, auth }: Ctx) {
  app.get('/expenses', auth, require_('report:view'), async (q, r) => {
    const { from, to } = q.query as Record<string, string | undefined>;
    r.json((await repo.listExpenses(q.session!.businessId)).filter(e => (!from || e.date >= from) && (!to || e.date <= to)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)));
  });
  app.post('/expenses', auth, require_('expense:write'), async (q, r) => {
    const s = q.session!; const p = expenseSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    if (p.data.method !== 'cash' && (p.data.reference?.length ?? 0) < 4) return r.status(400).json({ error: 'reference_required' });
    if (p.data.date > now().toISOString().slice(0, 10)) return r.status(400).json({ error: 'future_date' });
    const e: Expense = { ...p.data, id: randomUUID(), by: s.uid, byName: s.name, createdAt: now().toISOString() };
    await repo.saveExpense(s.businessId, e); r.status(201).json(e);
  });
  // Expenses are never deleted. The owner voids a wrong one with a reason, and it stays on record.
  app.post('/expenses/:id/void', auth, require_('expense:void'), async (q, r) => {
    const s = q.session!; const reason = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(q.body); if (!reason.success) return r.status(400).json({ error: 'reason_required' });
    const e = await repo.getExpense(s.businessId, q.params.id); if (!e) return r.status(404).json({ error: 'not_found' });
    if (!e.voidedAt) { e.voidedAt = now().toISOString(); e.voidReason = reason.data.reason; await repo.saveExpense(s.businessId, e); }
    r.json(e);
  });

  app.get('/reports/financial', auth, require_('report:view'), async (q, r) => {
    const s = q.session!; const p = periodSchema.safeParse(q.query); if (!p.success || p.data.from > p.data.to) return r.status(400).json({ error: 'bad_period' });
    const b = s.businessId;
    const [orders, payments, docs, expenses, pos, products] = await Promise.all([repo.listOrders(b), repo.listPayments(b), repo.listDocuments(b), repo.listExpenses(b), repo.listPurchaseOrders(b), repo.listProducts(b)]);
    r.json(buildFinancials({ orders, payments, docs, expenses, pos, products, from: p.data.from, to: p.data.to, today: now().toISOString().slice(0, 10) }));
  });

  // Everything the dashboard needs in one call.
  app.get('/reports/overview', auth, require_('report:view'), async (q, r) => {
    const b = q.session!.businessId;
    const [orders, docs, jobs, products] = await Promise.all([repo.listOrders(b), repo.listDocuments(b), repo.listJobs(b), repo.listProducts(b)]);
    r.json(buildOverview({ orders, docs, jobs, products, today: now().toISOString().slice(0, 10) }));
  });

  // What is moving and what needs attention in stock, across showroom and warehouse.
  app.get('/reports/stock', auth, require_('report:view'), async (q, r) => {
    const b = q.session!.businessId;
    const [orders, docs, products] = await Promise.all([repo.listOrders(b), repo.listDocuments(b), repo.listProducts(b)]);
    r.json(buildStockReport({ products, orders, docs, today: now().toISOString().slice(0, 10) }));
  });
}
