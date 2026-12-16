import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { nextJobNumber, nextJobStatuses, type Job, type JobEvent } from '@limepos/shared';
import { require_ } from '../auth';
import type { Ctx } from './ctx';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const createSchema = z.object({ type: z.enum(['delivery', 'installation', 'both']), customerId: z.string().min(1).max(80), invoiceId: z.string().max(80).optional(), siteAddress: z.string().trim().max(300).optional(), scheduledFor: date, timeSlot: z.string().trim().max(40).optional(), assigneeUid: z.string().max(80).optional(), notes: z.string().trim().max(1000).optional(), items: z.array(z.string().trim().min(1).max(200)).max(50).optional() });
const patchSchema = z.object({ siteAddress: z.string().trim().min(1).max(300).optional(), scheduledFor: date.optional(), timeSlot: z.string().trim().max(40).optional(), assigneeUid: z.string().max(80).nullable().optional(), notes: z.string().trim().max(1000).optional() });
const statusSchema = z.object({ status: z.enum(['in_progress', 'done', 'cancelled']), note: z.string().trim().max(500).optional(), receivedBy: z.string().trim().max(80).optional() });

export function registerJobs(app: Express, { repo, now, auth }: Ctx) {
  const ev = (s: { uid: string; name: string }, status: JobEvent['status'], note?: string): JobEvent => ({ at: now().toISOString(), by: s.uid, byName: s.name, status, note });
  async function assignee(biz: string, uid?: string | null) {
    if (!uid) return { ok: true as const, name: undefined };
    const m = await repo.getStaff(biz, uid); if (!m || m.disabled || m.role === 'kitchen') return { ok: false as const };
    return { ok: true as const, name: m.name };
  }

  app.get('/jobs', auth, require_('job:read'), async (q, r) => {
    const { status, assignee: who, from, to } = q.query as Record<string, string | undefined>;
    const me = q.session!;
    // attendants only ever see jobs given to them
    const rows = (await repo.listJobs(me.businessId)).filter(j => (me.role !== 'attendant' || j.assigneeUid === me.uid) && (!status || j.status === status) && (!who || j.assigneeUid === who) && (!from || j.scheduledFor >= from) && (!to || j.scheduledFor <= to));
    r.json(rows.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.number.localeCompare(b.number)));
  });
  app.get('/jobs/:id', auth, require_('job:read'), async (q, r) => {
    const j = await repo.getJob(q.session!.businessId, q.params.id);
    if (!j || (q.session!.role === 'attendant' && j.assigneeUid !== q.session!.uid)) return r.status(404).json({ error: 'not_found' });
    r.json(j);
  });

  app.post('/jobs', auth, require_('job:write'), async (q, r) => {
    const s = q.session!; const p = createSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const c = await repo.getCustomer(s.businessId, p.data.customerId); if (!c) return r.status(409).json({ error: 'customer_not_found' });
    let invoiceNumber: string | undefined; let items = p.data.items ?? [];
    if (p.data.invoiceId) {
      const d = await repo.getDocument(s.businessId, p.data.invoiceId);
      if (!d || d.kind !== 'invoice' || d.status === 'void') return r.status(409).json({ error: 'invoice_not_found' });
      if (d.customerId !== c.id) return r.status(409).json({ error: 'invoice_customer_mismatch' });
      invoiceNumber = d.number; if (!items.length) items = d.lines.map(l => `${l.qty}${l.unit && l.unit !== 'each' ? ' ' + l.unit : ' ×'} ${l.description}`);
    }
    const siteAddress = p.data.siteAddress || c.address; if (!siteAddress) return r.status(400).json({ error: 'site_address_required' });
    const a = await assignee(s.businessId, p.data.assigneeUid); if (!a.ok) return r.status(409).json({ error: 'assignee_not_available' });
    const job: Job = { id: randomUUID(), number: nextJobNumber((await repo.listJobs(s.businessId)).map(j => j.number)), type: p.data.type, status: 'scheduled', customerId: c.id, customerName: c.name, customerPhone: c.phone,
      invoiceId: p.data.invoiceId, invoiceNumber, items, siteAddress, scheduledFor: p.data.scheduledFor, timeSlot: p.data.timeSlot, assigneeUid: p.data.assigneeUid, assigneeName: a.name, notes: p.data.notes, history: [ev(s, 'created')], createdAt: now().toISOString(), createdBy: s.uid };
    await repo.saveJob(s.businessId, job); r.status(201).json(job);
  });

  app.patch('/jobs/:id', auth, require_('job:write'), async (q, r) => {
    const s = q.session!; const p = patchSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const j = await repo.getJob(s.businessId, q.params.id); if (!j) return r.status(404).json({ error: 'not_found' });
    if (!nextJobStatuses(j.status).length) return r.status(409).json({ error: 'job_closed' });
    const notes: string[] = [];
    if (p.data.assigneeUid !== undefined) { const a = await assignee(s.businessId, p.data.assigneeUid); if (!a.ok) return r.status(409).json({ error: 'assignee_not_available' }); if (p.data.assigneeUid !== j.assigneeUid) notes.push(`assigned to ${a.name ?? 'nobody'}`); j.assigneeUid = p.data.assigneeUid ?? undefined; j.assigneeName = a.name; }
    if (p.data.scheduledFor && p.data.scheduledFor !== j.scheduledFor) { notes.push(`moved to ${p.data.scheduledFor}`); j.scheduledFor = p.data.scheduledFor; }
    if (p.data.timeSlot !== undefined) j.timeSlot = p.data.timeSlot || undefined;
    if (p.data.siteAddress && p.data.siteAddress !== j.siteAddress) { notes.push('address changed'); j.siteAddress = p.data.siteAddress; }
    if (p.data.notes !== undefined) j.notes = p.data.notes || undefined;
    if (notes.length) j.history.push(ev(s, 'edited', notes.join(', ')));
    await repo.saveJob(s.businessId, j); r.json(j);
  });

  app.post('/jobs/:id/status', auth, require_('job:status'), async (q, r) => {
    const s = q.session!; const p = statusSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const j = await repo.getJob(s.businessId, q.params.id);
    if (!j || (s.role === 'attendant' && j.assigneeUid !== s.uid)) return r.status(404).json({ error: 'not_found' });
    if (s.role === 'attendant' && p.data.status === 'cancelled') return r.status(403).json({ error: 'forbidden' });   // only a manager cancels
    if (!nextJobStatuses(j.status).includes(p.data.status)) return r.status(409).json({ error: 'bad_transition', from: j.status });
    j.status = p.data.status; if (p.data.status === 'done') { j.completedAt = now().toISOString(); j.receivedBy = p.data.receivedBy || undefined; }
    j.history.push(ev(s, p.data.status, p.data.note)); await repo.saveJob(s.businessId, j); r.json(j);
  });
}
