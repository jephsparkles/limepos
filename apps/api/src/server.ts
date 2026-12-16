import { initializeApp, applicationDefault, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createApp } from './app';
import { MemoryRepo } from './repo/memory';
import { FirestoreRepo } from './repo/firestore';
import { devVerifier, firebaseVerifier } from './auth';

const prod = process.env.NODE_ENV === 'production';
let repo, verifier;
if (prod || process.env.USE_FIREBASE === '1') {
  // Railway/Vercel-style hosts: put the whole service-account JSON in FIREBASE_SERVICE_ACCOUNT_JSON. Locally: GOOGLE_APPLICATION_CREDENTIALS=path.
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  initializeApp({ credential: sa ? cert(JSON.parse(sa)) : applicationDefault() });
  repo = new FirestoreRepo();
  verifier = firebaseVerifier(async t => { const d = await getAuth().verifyIdToken(t); return { uid: d.uid, name: d.name, role: d.role as never, businessId: d.businessId as string }; });
} else {
  console.warn('DEV MODE: in-memory data, dev tokens enabled (token: dev:<uid>:<name>:<role>:<businessId>)');
  const mem = new MemoryRepo(); repo = mem; verifier = devVerifier;
  const seed: [string, string, number, number, number, boolean][] = [
    ['Bread', 'Food', 12, 8, 40, true], ['Malta Guinness', 'Drinks', 15, 10, 30, true], ['Milo', 'Drinks', 37, 28, 12, true], ['Club Beer', 'Drinks', 15, 9, 4, true],
    ['Jollof Rice & Chicken', 'Mains', 35, 18, 0, false], ['Banku & Tilapia', 'Mains', 55, 30, 0, false], ['Waakye Special', 'Mains', 32, 16, 0, false], ['Fries', 'Sides', 15, 6, 25, true],
  ];
  seed.forEach(([name, category, price, costPrice, stock, trackStock], i) =>
    mem.saveProduct('sweetmango', { id: `p${i + 1}`, name, category, price, costPrice, stock, trackStock, lowStockAt: 5, available: true }));
}
const port = Number(process.env.PORT ?? 8080);
createApp(repo, verifier).listen(port, () => console.log(`Lime POS API on :${port}`));
