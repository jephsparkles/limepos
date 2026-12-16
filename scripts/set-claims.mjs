// Usage: node scripts/set-claims.mjs <email> <role> <businessId> [displayName]
// Creates the user if missing, then sets role + businessId as custom claims.
// Needs GOOGLE_APPLICATION_CREDENTIALS (path to service-account JSON) or FIREBASE_SERVICE_ACCOUNT_JSON.
import { initializeApp, applicationDefault, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const [email, role, businessId, name] = process.argv.slice(2);
const ROLES = ['owner', 'manager', 'attendant', 'kitchen'];
if (!email || !ROLES.includes(role) || !businessId) { console.error('Usage: node scripts/set-claims.mjs <email> <owner|manager|attendant|kitchen> <businessId> [name]'); process.exit(1); }

const sa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
initializeApp({ credential: sa ? cert(JSON.parse(sa)) : applicationDefault() });
const auth = getAuth();
let user;
try { user = await auth.getUserByEmail(email); }
catch { user = await auth.createUser({ email, displayName: name, password: crypto.randomUUID() + 'Aa1!' }); console.log('Created user. Send them a password reset link from the Firebase console.'); }
if (name && user.displayName !== name) await auth.updateUser(user.uid, { displayName: name });
await auth.setCustomUserClaims(user.uid, { role, businessId });
console.log(`OK: ${email} is now ${role} at ${businessId}. They must sign out and in (or refresh their token) to pick it up.`);
