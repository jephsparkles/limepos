import type { Module, Role } from '@limepos/shared';
export type Tab = 'dashboard' | 'profile' | 'counter' | 'documents' | 'jobs' | 'purchasing' | 'accounting' | 'settings' | 'kitchen' | 'products' | 'customers' | 'staff' | 'reports' | 'facilities' | 'help';
const ALL: Role[] = ['owner', 'manager', 'attendant', 'kitchen'];
const DEFS: { id: Tab; label: string; roles: Role[]; module?: Module }[] = [
  { id: 'dashboard', label: 'Dashboard', roles: ['owner', 'manager'], module: 'dashboard' },
  { id: 'counter', label: 'Sell', roles: ['owner', 'manager', 'attendant'], module: 'counter' },
  { id: 'kitchen', label: 'Kitchen', roles: ALL, module: 'kitchen' },
  { id: 'products', label: 'Products', roles: ['owner', 'manager'], module: 'products' },
  { id: 'customers', label: 'Customers', roles: ['owner', 'manager', 'attendant'], module: 'customers' },
  { id: 'documents', label: 'Quotes & invoices', roles: ['owner', 'manager', 'attendant'], module: 'documents' },
  { id: 'jobs', label: 'Deliveries & installs', roles: ['owner', 'manager', 'attendant'], module: 'jobs' },
  { id: 'purchasing', label: 'Purchasing', roles: ['owner', 'manager'], module: 'purchasing' },
  { id: 'staff', label: 'Staff', roles: ['owner', 'manager'], module: 'staff' },
  { id: 'accounting', label: 'Accounting', roles: ['owner', 'manager'], module: 'accounting' },
  { id: 'reports', label: 'Reports & analytics', roles: ['owner', 'manager'] },
  { id: 'facilities', label: 'Facilities', roles: ['owner', 'manager'] },
  { id: 'settings', label: 'Settings', roles: ['owner'], module: 'settings' },
  { id: 'help', label: 'Help & support', roles: ALL },
];
/** Tabs a person sees: their role allows it AND their business type includes the module (a showroom never sees Kitchen). */
export const tabsFor = (role: Role, modules: Module[]) => DEFS.filter(t => t.roles.includes(role) && (!t.module || modules.includes(t.module)));
export const defaultTab = (role: Role, modules: Module[]): Tab => tabsFor(role, modules)[0]?.id ?? 'counter';
