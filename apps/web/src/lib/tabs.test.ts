import { describe, it, expect } from 'vitest';
import { modulesFor } from '@limepos/shared';
import { tabsFor, defaultTab } from './tabs';
const ids = (r: Parameters<typeof tabsFor>[0], t: Parameters<typeof modulesFor>[0]) => tabsFor(r, modulesFor(t)).map(x => x.id);
describe('tabs by role and business type', () => {
  it('showroom owner: no kitchen, has products/customers/staff', () => expect(ids('owner', 'showroom')).toEqual(['counter', 'products', 'customers', 'documents', 'staff', 'dashboard', 'settings']));
  it('restaurant owner gets the kitchen', () => expect(ids('owner', 'restaurant')).toContain('kitchen'));
  it('attendant sells and sees customers only', () => expect(ids('attendant', 'showroom')).toEqual(['counter', 'customers', 'documents']));
  it('kitchen staff see only the kitchen, and open on it', () => { expect(ids('kitchen', 'restaurant')).toEqual(['kitchen']); expect(defaultTab('kitchen', modulesFor('restaurant'))).toBe('kitchen'); });
});
