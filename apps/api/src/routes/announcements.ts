import type { Express, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import type { Announcement } from '@limepos/shared';
import type { Ctx } from './ctx';

const url = z.string().trim().max(300).regex(/^https:\/\/[^\s]+$/, 'must be an https link');
const body = z.object({
  kind: z.enum(['maintenance', 'feature', 'offer', 'notice']), title: z.string().trim().min(1).max(80), body: z.string().trim().max(400).optional(),
  linkUrl: url.optional().or(z.literal('')), linkLabel: z.string().trim().max(30).optional(), startsAt: z.string().max(30).optional().or(z.literal('')), endsAt: z.string().max(30).optional().or(z.literal('')), active: z.boolean().default(true),
});
const ORDER = { maintenance: 0, notice: 1, feature: 2, offer: 3 } as const;

/** Notices from Lime POS to every business. Anyone signed in can read the live ones; only platform admins (verified emails in PLATFORM_ADMIN_EMAILS) can change them. */
export function registerAnnouncements(app: Express, { repo, now, auth, identity, platformAdmins }: Ctx) {
  const isAdmin = (q: Request) => !!q.identity?.email && q.identity.emailVerified === true && platformAdmins.includes(q.identity.email.toLowerCase());
  const adminOnly = (q: Request, r: Response, n: NextFunction) => isAdmin(q) ? n() : r.status(403).json({ error: 'forbidden', needs: 'platform:admin' });
  const live = (a: Announcement, at: string) => a.active && (!a.startsAt || a.startsAt <= at) && (!a.endsAt || a.endsAt >= at);
  const clean = (d: z.infer<typeof body>) => ({ kind: d.kind, title: d.title, body: d.body || undefined, linkUrl: d.linkUrl || undefined, linkLabel: d.linkUrl ? d.linkLabel || 'Learn more' : undefined, startsAt: d.startsAt || undefined, endsAt: d.endsAt || undefined, active: d.active });
  const strip = <T extends object>(o: T) => JSON.parse(JSON.stringify(o)) as T;

  app.get('/announcements', auth, async (_q, r) => { const at = now().toISOString(); r.json((await repo.listAnnouncements()).filter(a => live(a, at)).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || b.createdAt.localeCompare(a.createdAt))); });
  app.get('/platform/me', identity, (q, r) => r.json({ admin: isAdmin(q) }));
  app.get('/platform/announcements', identity, adminOnly, async (_q, r) => r.json((await repo.listAnnouncements()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  app.post('/platform/announcements', identity, adminOnly, async (q, r) => {
    const p = body.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const t = now().toISOString(); const a: Announcement = strip({ id: randomUUID(), ...clean(p.data), createdAt: t, updatedAt: t }); await repo.saveAnnouncement(a); r.status(201).json(a);
  });
  app.put('/platform/announcements/:id', identity, adminOnly, async (q, r) => {
    const p = body.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const cur = (await repo.listAnnouncements()).find(x => x.id === q.params.id); if (!cur) return r.status(404).json({ error: 'not_found' });
    const a: Announcement = strip({ id: cur.id, ...clean(p.data), createdAt: cur.createdAt, updatedAt: now().toISOString() }); await repo.saveAnnouncement(a); r.json(a);
  });
  app.delete('/platform/announcements/:id', identity, adminOnly, async (q, r) => { await repo.deleteAnnouncement(q.params.id); r.json({ ok: true }); });
}
