import { initializeApp, applicationDefault, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createApp } from './app';
import { MemoryRepo } from './repo/memory';
import { FirestoreRepo } from './repo/firestore';
import { FirebaseAuthAdmin, MemoryAuthAdmin } from './auth-admin';
import { devIdentity, devVerifier, type Identity, type IdentityVerifier, type Verifier } from './auth';
import type { Role } from '@limepos/shared';
import { seedDemo } from './seed';

process.on('unhandledRejection', e => console.error('Unhandled rejection (server kept running):', e));
const prod = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT ?? 8080);

async function main() {
  if (prod || process.env.USE_FIREBASE === '1') {
    // Railway-style hosts: put the whole service-account JSON in FIREBASE_SERVICE_ACCOUNT_JSON. Locally: GOOGLE_APPLICATION_CREDENTIALS=path.
    const sa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    initializeApp({ credential: sa ? cert(JSON.parse(sa)) : applicationDefault() });
    // checkRevoked=true so a disabled staff member is locked out immediately, not after their token expires. Results are cached for 60s to keep requests fast.
    const cache = new Map<string, { at: number; id: Identity | null }>();
    const identity: IdentityVerifier = async t => {
      const hit = cache.get(t); if (hit && Date.now() - hit.at < 60_000) return hit.id;
      let id: Identity | null = null;
      try { const d = await getAuth().verifyIdToken(t, true); id = { uid: d.uid, name: d.name ?? d.email ?? d.uid, email: d.email, emailVerified: d.email_verified === true, role: d.role as Role | undefined, businessId: d.businessId as string | undefined }; } catch { id = null; }
      if (cache.size > 5000) cache.clear(); cache.set(t, { at: Date.now(), id }); return id;
    };
    const verifier: Verifier = async t => { const i = await identity(t); return i?.role && i.businessId ? { uid: i.uid, name: i.name, role: i.role, businessId: i.businessId } : null; };
    return createApp(new FirestoreRepo(), verifier, { authAdmin: new FirebaseAuthAdmin(), identity });
  }
  console.warn('DEV MODE: in-memory data, dev tokens enabled (token: dev:<uid>:<name>:<role>:<businessId>)');
  const repo = new MemoryRepo(); await seedDemo(repo);
  return createApp(repo, devVerifier, { authAdmin: new MemoryAuthAdmin(), identity: devIdentity });
}
main().then(app => app.listen(port, () => console.log(`Lime POS API on :${port}`))).catch(e => { console.error('Failed to start:', e); process.exit(1); });
