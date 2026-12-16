import { describe, it, expect } from 'vitest';
import { initials, avatarColor } from './avatar';
describe('avatar', () => {
  it('uses first and last initials', () => { expect(initials('Efua Owner')).toBe('EO'); expect(initials('kofi')).toBe('K'); expect(initials('  ama  boateng owusu ')).toBe('AO'); expect(initials('')).toBe('?'); });
  it('colour is stable per name', () => { expect(avatarColor('Efua Owner')).toBe(avatarColor('Efua Owner')); expect(avatarColor('x')).toMatch(/^#/); });
});
