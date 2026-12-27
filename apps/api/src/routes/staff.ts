import type { Express } from 'express';
import { z } from 'zod';
import { modulesFor, type Role, type StaffMember } from '@limepos/shared';
import { require_ } from '../auth';
import type { Ctx } from './ctx';

const createSchema = z.object({ name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email().max(120), role: z.enum(['manager', 'attendant', 'kitchen']) });
const patchSchema = z.object({ name: z.string().trim().min(1).max(80).optional(), role: z.enum(['manager', 'attendant', 'kitchen']).optional(), disabled: z.boolean().optional() });

export function registerStaff(app: Express, { repo, now, auth, authAdmin }: Ctx) {
  const roleAllowed = async (biz: string, role: Role) => { if (role !== 'kitchen') return true; const b = await repo.getBusiness(biz); return !b || modulesFor(b.type).includes('kitchen'); };
  app.get('/staff', auth, require_('staff:view'), async (q, r) => r.json((await repo.listStaff(q.session!.businessId)).sort((a, b) => a.name.localeCompare(b.name))));

  app.post('/staff', auth, require_('staff:manage'), async (q, r) => {
    const s = q.session!; const p = createSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    if (!(await roleAllowed(s.businessId, p.data.role))) return r.status(400).json({ error: 'role_not_available' });
    let user = await authAdmin.findByEmail(p.data.email);
    if (user) {
      const inBiz = user.claims.businessId as string | undefined;
      if (inBiz && inBiz !== s.businessId) return r.status(409).json({ error: 'email_in_use' });
      if (inBiz === s.businessId) return r.status(409).json({ error: 'already_staff' });
    } else user = { ...(await authAdmin.create({ email: p.data.email, name: p.data.name })), email: p.data.email, claims: {}, disabled: false };
    await authAdmin.setClaims(user.uid, { role: p.data.role, businessId: s.businessId });
    const m: StaffMember = { uid: user.uid, name: p.data.name, email: p.data.email, role: p.data.role, disabled: false, createdAt: now().toISOString() };
    await repo.saveStaff(s.businessId, m);
    r.status(201).json({ staff: m, resetLink: await authAdmin.resetLink(p.data.email) });   // owner shares this link privately; it lets them set a password
  });

  app.patch('/staff/:uid', auth, require_('staff:manage'), async (q, r) => {
    const s = q.session!; const p = patchSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    if (q.params.uid === s.uid) return r.status(409).json({ error: 'cannot_change_self' });
    const m = await repo.getStaff(s.businessId, q.params.uid); if (!m) return r.status(404).json({ error: 'not_found' });
    if (m.role === 'owner') return r.status(409).json({ error: 'cannot_change_owner' });
    if (p.data.role && !(await roleAllowed(s.businessId, p.data.role))) return r.status(400).json({ error: 'role_not_available' });
    if (p.data.role && p.data.role !== m.role) { await authAdmin.setClaims(m.uid, { role: p.data.role, businessId: s.businessId }); m.role = p.data.role; if (m.role !== 'attendant') delete m.grants; }
    if (p.data.name && p.data.name !== m.name) { await authAdmin.setName(m.uid, p.data.name); m.name = p.data.name; }
    if (p.data.disabled !== undefined && p.data.disabled !== m.disabled) { await authAdmin.setDisabled(m.uid, p.data.disabled); m.disabled = p.data.disabled; }
    await repo.saveStaff(s.businessId, m); r.json(m);
  });

  // Management (owner or manager) can switch invoicing on or off for an attendant. Role changes stay owner-only.
  app.put('/staff/:uid/grants', auth, require_('staff:grant'), async (q, r) => {
    const s = q.session!; const p = z.object({ grants: z.array(z.enum(['invoicing'])).max(5) }).safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const m = await repo.getStaff(s.businessId, q.params.uid); if (!m) return r.status(404).json({ error: 'not_found' });
    if (m.role !== 'attendant') return r.status(409).json({ error: 'grants_only_for_attendants' });
    m.grants = [...new Set(p.data.grants)]; if (!m.grants.length) delete m.grants;
    await repo.saveStaff(s.businessId, m); r.json(m);
  });

  app.post('/staff/:uid/reset-link', auth, require_('staff:manage'), async (q, r) => {
    const m = await repo.getStaff(q.session!.businessId, q.params.uid); if (!m) return r.status(404).json({ error: 'not_found' });
    r.json({ resetLink: await authAdmin.resetLink(m.email) });
  });
}
