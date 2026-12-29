import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { normalizePhone, toPesewas, fromPesewas, type Customer } from '@limepos/shared';
import { require_ } from '../auth';
import type { Ctx } from './ctx';

const fields = z.object({
  name: z.string().trim().min(1).max(120), kind: z.enum(['individual', 'contractor', 'architect', 'company']).optional(),
  phone: z.string().max(30).optional(), email: z.string().email().max(120).optional().or(z.literal('')), address: z.string().max(300).optional(), notes: z.string().max(1000).optional(),
});
export function registerCustomers(app: Express, { repo, now, auth }: Ctx) {
  const clean = (d: z.infer<typeof fields>): { ok: true; v: Partial<Customer> } | { ok: false } => {
    const v: Partial<Customer> = { ...d, email: d.email || undefined };
    if (d.phone !== undefined) { const p = normalizePhone(d.phone); if (!p.ok) return { ok: false }; v.phone = p.value; }
    return { ok: true, v };
  };
  app.get('/customers', auth, require_('customer:read'), async (q, r) => {
    const term = String(q.query.q ?? '').trim().toLowerCase(), digits = term.replace(/\D/g, '');
    const np = normalizePhone(term); const full = np.ok && np.value ? np.value.replace(/\D/g, '') : '';   // "024 555 0101" also finds +233245550101
    const all = await repo.listCustomers(q.session!.businessId);
    const hit = all.filter(c => !term || c.name.toLowerCase().includes(term) || (c.email ?? '').toLowerCase().includes(term) || (digits.length >= 3 && [digits, full].filter(Boolean).some(d => (c.phone ?? '').replace(/\D/g, '').includes(d))));
    r.json(hit.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 50));
  });
  app.post('/customers', auth, require_('customer:write'), async (q, r) => {
    const p = fields.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const c = clean(p.data); if (!c.ok) return r.status(400).json({ error: 'bad_phone' });
    const cust: Customer = { kind: 'individual', ...c.v, name: p.data.name, id: randomUUID(), createdAt: now().toISOString(), createdBy: q.session!.uid } as Customer;
    await repo.saveCustomer(q.session!.businessId, cust); r.status(201).json(cust);
  });
  app.patch('/customers/:id', auth, require_('customer:write'), async (q, r) => {
    const p = fields.partial().safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const cur = await repo.getCustomer(q.session!.businessId, q.params.id); if (!cur) return r.status(404).json({ error: 'not_found' });
    const c = clean(p.data as z.infer<typeof fields>); if (!c.ok) return r.status(400).json({ error: 'bad_phone' });
    const next = { ...cur, ...Object.fromEntries(Object.entries(c.v).filter(([, v]) => v !== undefined)) } as Customer;
    await repo.saveCustomer(q.session!.businessId, next); r.json(next);
  });
  app.get('/customers/:id', auth, require_('customer:read'), async (q, r) => {
    const biz = q.session!.businessId; const c = await repo.getCustomer(biz, q.params.id); if (!c) return r.status(404).json({ error: 'not_found' });
    const orders = (await repo.listOrders(biz)).filter(o => o.customerId === c.id && o.status !== 'void').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    r.json({ customer: c, orders: orders.slice(0, 50), totals: { orders: orders.length, spent: fromPesewas(orders.reduce((s, o) => s + toPesewas(o.total), 0)) } });
  });
}
