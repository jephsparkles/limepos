import type { Request, Response, NextFunction } from 'express';
import { can, type Permission, type Role, type Session } from '@limepos/shared';
declare module 'express-serve-static-core' { interface Request { session?: Session } }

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
