import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
/** Set these in apps/web/.env.local (dev) and in Vercel (production). They identify the project; they are not secrets. */
const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};
/** No config = demo mode (local development only: the live API refuses demo tokens). */
export const firebaseEnabled = Boolean(cfg.apiKey && cfg.projectId && cfg.appId);
export const auth = firebaseEnabled ? getAuth(initializeApp(cfg)) : null;
/** True while a brand-new owner is mid-signup (account made, business not yet), so App does not show "not assigned to a business". */
export const signupState = { inFlight: false };
