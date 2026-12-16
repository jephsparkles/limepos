import type { Module, Role } from '@limepos/shared';
export type Tab = 'counter' | 'kitchen' | 'products' | 'customers' | 'staff' | 'dashboard';
const ALL: Role[] = ['owner', 'manager', 'attendant', 'kitchen'];
const DEFS: { id: Tab; label: string; roles: Role[]; module: Module }[] = [
  { id: 'counter', label: 'Sell', roles: ['owner', 'manager', 'attendant'], module: 'counter' },
  { id: 'kitchen', label: 'Kitchen', roles: ALL, module: 'kitchen' },
  { id: 'products', label: 'Products', roles: ['owner', 'manager'], module: 'products' },
  { id: 'customers', label: 'Customers', roles: ['owner', 'manager', 'attendant'], module: 'customers' },
  { id: 'staff', label: 'Staff', roles: ['owner', 'manager'], module: 'staff' },
  { id: 'dashboard', label: 'Dashboard', roles: ['owner', 'manager'], module: 'dashboard' },
];
/** Tabs a person sees: their role allows it AND their business type includes the module (a showroom never sees Kitchen). */
export const tabsFor = (role: Role, modules: Module[]) => DEFS.filter(t => t.roles.includes(role) && modules.includes(t.module));
export const defaultTab = (role: Role, modules: Module[]): Tab => tabsFor(role, modules)[0]?.id ?? 'counter';
