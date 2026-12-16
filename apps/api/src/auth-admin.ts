import { randomUUID } from 'node:crypto';
import { getAuth, type Auth } from 'firebase-admin/auth';
/** Everything the API needs from the identity provider, so routes can be tested without Firebase. */
export interface AuthUser { uid: string; email: string; claims: Record<string, unknown>; disabled: boolean }
export interface AuthAdmin {
  findByEmail(email: string): Promise<AuthUser | null>;
  create(input: { email: string; name: string }): Promise<{ uid: string }>;
  setClaims(uid: string, claims: Record<string, unknown>): Promise<void>;
  setName(uid: string, name: string): Promise<void>;
  setDisabled(uid: string, disabled: boolean): Promise<void>;     // also signs the person out everywhere
  resetLink(email: string): Promise<string>;
}
export class MemoryAuthAdmin implements AuthAdmin {
  users = new Map<string, AuthUser & { name: string }>();
  async findByEmail(email: string) { return [...this.users.values()].find(u => u.email === email.toLowerCase()) ?? null; }
  async create(i: { email: string; name: string }) { const uid = 'u_' + randomUUID().slice(0, 8); this.users.set(uid, { uid, email: i.email.toLowerCase(), name: i.name, claims: {}, disabled: false }); return { uid }; }
  async setClaims(uid: string, claims: Record<string, unknown>) { const u = this.users.get(uid) ?? { uid, email: '', name: '', claims: {}, disabled: false }; u.claims = claims; this.users.set(uid, u); }
  async setName(uid: string, name: string) { this.users.get(uid)!.name = name; }
  async setDisabled(uid: string, d: boolean) { this.users.get(uid)!.disabled = d; }
  async resetLink(email: string) { return `https://example.test/reset?email=${encodeURIComponent(email)}`; }
}
export class FirebaseAuthAdmin implements AuthAdmin {
  private a: Auth; constructor(a: Auth = getAuth()) { this.a = a; }
  async findByEmail(email: string) {
    try { const u = await this.a.getUserByEmail(email); return { uid: u.uid, email: u.email ?? email, claims: u.customClaims ?? {}, disabled: u.disabled }; }
    catch (e) { if ((e as { code?: string }).code === 'auth/user-not-found') return null; throw e; }
  }
  async create(i: { email: string; name: string }) { const u = await this.a.createUser({ email: i.email, displayName: i.name, password: randomUUID() + 'Aa1!' }); return { uid: u.uid }; }
  async setClaims(uid: string, claims: Record<string, unknown>) { await this.a.setCustomUserClaims(uid, claims); }
  async setName(uid: string, name: string) { await this.a.updateUser(uid, { displayName: name }); }
  async setDisabled(uid: string, disabled: boolean) { await this.a.updateUser(uid, { disabled }); if (disabled) await this.a.revokeRefreshTokens(uid); }
  async resetLink(email: string) { return this.a.generatePasswordResetLink(email); }
}
