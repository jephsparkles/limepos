import { describe, it, expect } from 'vitest';
import { modulesFor } from '@limepos/shared';
import { navFor, groupOf } from './nav';
const labels = (r: Parameters<typeof navFor>[0], t: Parameters<typeof modulesFor>[0]) => navFor(r, modulesFor(t)).map(g => g.label);
describe('sidebar groups', () => {
  it('a showroom owner sees the full ERP menu in order', () => expect(labels('owner', 'showroom')).toEqual(['Dashboard', 'Sales & CRM', 'Procurement', 'Inventory', 'Finance', 'HR & Payroll', 'Projects', 'Facilities', 'Reports & Analytics', 'Settings', 'Help & Support']));
  it('a restaurant has no procurement or projects, and Sales holds the kitchen', () => { expect(labels('owner', 'restaurant')).not.toContain('Procurement'); expect(labels('owner', 'restaurant')).not.toContain('Projects'); expect(navFor('owner', modulesFor('restaurant')).find(g => g.id === 'sales')!.tabs.map(t => t.id)).toContain('kitchen'); });
  it('an attendant only sees Sales, Projects and Help', () => expect(labels('attendant', 'showroom')).toEqual(['Sales & CRM', 'Projects', 'Help & Support']));
  it('every tab belongs to a group', () => { for (const t of ['dashboard', 'counter', 'kitchen', 'documents', 'customers', 'purchasing', 'products', 'accounting', 'staff', 'jobs', 'facilities', 'reports', 'settings', 'help'] as const) expect(groupOf(t)).toBeTruthy(); });
});
