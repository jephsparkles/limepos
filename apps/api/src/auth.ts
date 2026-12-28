import type { Request, Response, NextFunction } from 'express';
import { can, canWithGrants, type Grant, type Permission, type Role, type Session } from '@limepos/shared';
export interface Identity { uid: string; name: string; email?: string; role?: Role; businessId?: string; emailVerified?: boolean }
declare module 'express-serve-static-core' { interface Request { session?: Session; identity?: Identity } }
/** Like Verifier, but also accepts a signed-in user who has no business yet (needed for signup). */
export type IdentityVerifier = (token: string) => Promise<Identity | null>;
export const devIdentity: IdentityVerifier = async (t) => {            // "dev:<uid>:<name>:<role|none>:<businessId|none>"
  const [p, uid, name, role, businessId] = t.split(':'); if (p !== 'dev' || !uid) return null;
  return { uid, name: name || uid, email: `${uid}@dev.local`, emailVerified: true, role: role && role !== 'none' ? role as Role : undefined, businessId: businessId && businessId !== 'none' ? businessId : undefined };
};
export const authenticateIdentity = (v: IdentityVerifier) => async (req: Request, res: Response, next: NextFunction) => {
  const h = req.headers.authorization ?? ''; const i = h.startsWith('Bearer ') ? await v(h.slice(7)) : null;
  if (!i) return res.status(401).json({ error: 'unauthenticated' }); req.identity = i; next();
};

export type Verifier = (token: string) => Promise<Session | null>;

/** Production: verify Firebase ID token; role and businessId live in custom claims. */
export const firebaseVerifier = (verify: (t: string) => Promise<{ uid: string; name?: string; role?: Role; businessId?: string }>): Verifier =>
  async (token) => {
    try { const d = await verify(token); return d.role && d.businessId ? { uid: d.uid, name: d.name ?? d.uid, role: d.role, businessId: d.businessId } : null; }
    catch { return null; }
  };

/** Dev/test only: token format "dev:<uid>:<name>:<role>:<businessId>". Never enabled in production. */
export const devVerifier: Verifier = async (t) => {
  const [p, uid, name, role, businessId] = t.split(':');
  return p === 'dev' && uid && role && businessId ? { uid, name, role: role as Role, businessId } : null;
};

export const authenticate = (verifier: Verifier) => async (req: Request, res: Response, next: NextFunction) => {
  const h = req.headers.authorization ?? '';
  const s = h.startsWith('Bearer ') ? await verifier(h.slice(7)) : null;
  if (!s) return res.status(401).json({ error: 'unauthenticated' });
  req.session = s; next();
};
export const require_ = (p: Permission) => (req: Request, res: Response, next: NextFunction) =>
  req.session && can(req.session.role, p) ? next() : res.status(403).json({ error: 'forbidden', needs: p });

/** Like require_, but an attendant also passes when management has switched on a grant that covers this permission. The grant is read fresh from the staff record, so switching it off takes effect at once. */
export const requireOrGrant = (p: Permission, grantsOf: (s: Session) => Promise<readonly Grant[] | undefined>) => async (req: Request, res: Response, next: NextFunction) => {
  const s = req.session; if (!s) return res.status(401).json({ error: 'unauthenticated' });
  if (can(s.role, p) || (s.role === 'attendant' && canWithGrants(s.role, await grantsOf(s), p))) return next();
  res.status(403).json({ error: 'forbidden', needs: p });
};
