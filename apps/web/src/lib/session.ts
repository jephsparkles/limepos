import type { Role, Session } from '@limepos/shared';
const ROLES: Role[] = ['owner', 'manager', 'attendant', 'kitchen'];
/** Builds the app session from a Firebase user and its custom claims. Null = signed in but not assigned to a business yet. */
export function sessionFromClaims(user: { uid: string; displayName: string | null; email: string | null }, claims: Record<string, unknown>): Session | null {
  const role = claims.role, businessId = claims.businessId;
  if (typeof role !== 'string' || !ROLES.includes(role as Role) || typeof businessId !== 'string' || !businessId) return null;
  return { uid: user.uid, name: user.displayName || user.email?.split('@')[0] || 'Staff', role: role as Role, businessId };
}


/** Friendly text for Firebase Auth error codes. Wrong email and wrong password get the same message on purpose. */
export function authErrorMessage(code: string): string {
  switch (code) {
    case 'auth/invalid-credential': case 'auth/wrong-password': case 'auth/user-not-found': case 'auth/invalid-email': return 'Wrong email or password.';
    case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes, or reset your password.';
    case 'auth/user-disabled': return 'This account has been disabled. Ask the owner.';
    case 'auth/email-already-in-use': return 'That email already has an account. Sign in instead, or use "Forgot password?".';
    case 'auth/weak-password': return 'Choose a password with at least 6 characters.';
    case 'auth/network-request-failed': return 'No internet connection. Connect and try again.';
    default: return 'Could not sign in. Please try again.';
  }
}
