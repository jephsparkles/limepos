import { describe, it, expect } from 'vitest';
import { modulesFor } from '@limepos/shared';
import { tabsFor, defaultTab } from './tabs';
const ids = (r: Parameters<typeof tabsFor>[0], t: Parameters<typeof modulesFor>[0]) => tabsFor(r, modulesFor(t)).map(x => x.id);
describe('tabs by role and business type', () => {
  it('showroom owner: no kitchen, has products/customers/staff', () => expect(ids('owner', 'showroom')).toEqual(['dashboard', 'counter', 'products', 'stockreport', 'customers', 'documents', 'jobs', 'purchasing', 'staff', 'accounting', 'reports', 'facilities', 'settings', 'help']));
  it('a plain shop has no delivery jobs', () => expect(ids('owner', 'shop')).not.toContain('jobs'));
  it('restaurant owner gets the kitchen and accounting', () => { expect(ids('owner', 'restaurant')).toContain('kitchen'); expect(ids('owner', 'restaurant')).toContain('accounting'); });
  it('attendant sells and sees customers only, no quotes or invoices', () => expect(ids('attendant', 'showroom')).toEqual(['counter', 'customers', 'jobs', 'help']));
  it('a granted attendant also gets quotes and invoices', () => expect(tabsFor('attendant', modulesFor('showroom'), ['invoicing']).map(x => x.id)).toContain('documents'));
  it('kitchen staff see only the kitchen, and open on it', () => { expect(ids('kitchen', 'restaurant')).toEqual(['kitchen', 'help']); expect(defaultTab('kitchen', modulesFor('restaurant'))).toBe('kitchen'); });
});
