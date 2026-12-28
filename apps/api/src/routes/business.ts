import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { modulesFor, type Business } from '@limepos/shared';
import { require_ } from '../auth';
import type { Ctx } from './ctx';

const typeEnum = z.enum(['restaurant', 'shop', 'showroom']);
const putSchema = z.object({ name: z.string().trim().min(2).max(80), type: typeEnum, phone: z.string().max(30).optional(), address: z.string().max(300).optional(), email: z.string().email().max(120).optional().or(z.literal('')), tin: z.string().max(40).optional(), paymentInfo: z.string().max(300).optional(), terms: z.string().max(2000).optional(),
  logo: z.string().max(150_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).or(z.literal('')).optional(), brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).or(z.literal('')).optional(),
  taxes: z.array(z.object({ name: z.string().trim().min(1).max(30), rate: z.number().min(0).max(100) })).max(10).optional() });
const signupSchema = z.object({ businessName: z.string().trim().min(2).max(80), type: typeEnum });
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'business';

export function registerBusiness(app: Express, { repo, now, auth, authAdmin, identity }: Ctx) {
  app.get('/business', auth, async (q, r) => {
    const b = await repo.getBusiness(q.session!.businessId); if (!b) return r.status(404).json({ error: 'business_not_set_up' });
    const me = await repo.getStaff(q.session!.businessId, q.session!.uid);
    r.json({ business: b, modules: modulesFor(b.type), grants: me && !me.disabled ? me.grants ?? [] : [] });
  });
  // Creates or updates the business record for the caller's business (an owner finishing setup, or changing details).
  app.put('/business', auth, require_('business:write'), async (q, r) => {
    const s = q.session!; const p = putSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const cur = await repo.getBusiness(s.businessId);
    const b: Business = { ...cur, ...p.data, email: p.data.email || undefined, id: s.businessId, createdAt: cur?.createdAt ?? now().toISOString(), ownerUid: cur?.ownerUid ?? s.uid };
    if (!b.terms?.trim()) delete b.terms; if (!b.logo) delete b.logo; if (!b.brandColor) delete b.brandColor;   // an empty value means "remove it"
    await repo.saveBusiness(b); r.json({ business: b, modules: modulesFor(b.type) });
  });
  // New customer of Lime POS: they already created their login; this creates the business and makes them its owner.
  app.post('/signup', identity, async (q, r) => {
    const i = q.identity!; const p = signupSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    if (i.role || i.businessId) return r.status(409).json({ error: 'already_has_business' });
    const id = `${slug(p.data.businessName)}-${randomUUID().slice(0, 4)}`;
    await repo.saveBusiness({ id, name: p.data.businessName, type: p.data.type, createdAt: now().toISOString(), ownerUid: i.uid });
    await authAdmin.setClaims(i.uid, { role: 'owner', businessId: id });
    await repo.saveStaff(id, { uid: i.uid, name: i.name, email: i.email ?? '', role: 'owner', disabled: false, createdAt: now().toISOString() });
    r.status(201).json({ businessId: id, modules: modulesFor(p.data.type) });   // client must refresh its token to pick up the new claims
  });
}
