import { describe, it, expect } from 'vitest';
import { sessionFromClaims, authErrorMessage, defaultTab } from './session';
const u = { uid: 'u1', displayName: 'Kofi Asante', email: 'kofi@x.com' };
describe('sessionFromClaims', () => {
  it('maps valid claims', () => expect(sessionFromClaims(u, { role: 'attendant', businessId: 'sweetmango' })).toEqual({ uid: 'u1', name: 'Kofi Asante', role: 'attendant', businessId: 'sweetmango' }));
  it('falls back to the email name', () => expect(sessionFromClaims({ ...u, displayName: null }, { role: 'manager', businessId: 'b' })?.name).toBe('kofi'));
  it('rejects missing or invalid claims', () => {
    for (const c of [{}, { role: 'attendant' }, { businessId: 'b' }, { role: 'admin', businessId: 'b' }, { role: 'owner', businessId: '' }]) expect(sessionFromClaims(u, c)).toBeNull();
  });
  it('kitchen lands on kitchen screen', () => { expect(defaultTab('kitchen')).toBe('kitchen'); expect(defaultTab('manager')).toBe('counter'); });
});
describe('authErrorMessage', () => {
  it('does not reveal whether the email exists', () => expect(authErrorMessage('auth/user-not-found')).toBe(authErrorMessage('auth/wrong-password')));
  it('has a safe default', () => expect(authErrorMessage('auth/whatever')).toMatch(/try again/));
});
