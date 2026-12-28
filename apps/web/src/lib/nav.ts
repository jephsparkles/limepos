import type { Grant, Module, Role } from '@limepos/shared';
import { tabsFor, type Tab } from './tabs';
export type IconName = 'home' | 'sales' | 'cart' | 'box' | 'coins' | 'people' | 'briefcase' | 'building' | 'chart' | 'gear' | 'help' | 'truck' | 'cook' | 'doc' | 'user' | 'bag';
/** The sidebar groups. Every screen we already have sits under one of them, so nothing is lost; a group appears only when the person can open at least one of its screens. */
export const GROUPS: { id: string; label: string; icon: IconName; tabs: Tab[]; soon?: boolean }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'home', tabs: ['dashboard'] },
  { id: 'sales', label: 'Sales & CRM', icon: 'cart', tabs: ['counter', 'kitchen', 'documents', 'customers'] },
  { id: 'procurement', label: 'Procurement', icon: 'bag', tabs: ['purchasing'] },
  { id: 'inventory', label: 'Inventory', icon: 'box', tabs: ['products', 'stockreport'] },
  { id: 'finance', label: 'Finance', icon: 'coins', tabs: ['accounting'] },
  { id: 'hr', label: 'HR & Payroll', icon: 'people', tabs: ['staff'] },
  { id: 'projects', label: 'Projects', icon: 'briefcase', tabs: ['jobs'] },
  { id: 'facilities', label: 'Facilities', icon: 'building', tabs: ['facilities'], soon: true },
  { id: 'reports', label: 'Reports & Analytics', icon: 'chart', tabs: ['reports'] },
  { id: 'settings', label: 'Settings', icon: 'gear', tabs: ['settings'] },
  { id: 'platform', label: 'Platform', icon: 'gear', tabs: ['platform'] },
  { id: 'help', label: 'Help & Support', icon: 'help', tabs: ['help'] },
];
export const TAB_ICON: Partial<Record<Tab, IconName>> = { counter: 'cart', kitchen: 'cook', documents: 'doc', customers: 'user', jobs: 'truck' };
export interface NavGroup { id: string; label: string; icon: IconName; soon?: boolean; tabs: { id: Tab; label: string }[] }
export function navFor(role: Role, modules: Module[], grants?: readonly Grant[], platform?: boolean): NavGroup[] {
  const vis = tabsFor(role, modules, grants, platform);
  return GROUPS.map(g => ({ id: g.id, label: g.label, icon: g.icon, soon: g.soon, tabs: g.tabs.map(id => vis.find(t => t.id === id)).filter(Boolean).map(t => ({ id: t!.id, label: t!.label })) })).filter(g => g.tabs.length > 0);
}
export const groupOf = (tab: Tab) => GROUPS.find(g => g.tabs.includes(tab));
