import type { BusinessType } from './types';
/** What each business type gets. Kitchen and tables exist only for restaurants. */
export type Module = 'counter' | 'tables' | 'kitchen' | 'products' | 'customers' | 'staff' | 'dashboard' | 'warehouse';
const BASE: Module[] = ['counter', 'products', 'customers', 'staff', 'dashboard'];
export const modulesFor = (t: BusinessType): Module[] => t === 'restaurant' ? [...BASE, 'tables', 'kitchen'] : t === 'showroom' ? [...BASE, 'warehouse'] : BASE;
export const BUSINESS_TYPES: { id: BusinessType; label: string; blurb: string }[] = [
  { id: 'restaurant', label: 'Restaurant or bar', blurb: 'Table orders, kitchen screen, counter sales.' },
  { id: 'shop', label: 'Shop', blurb: 'Counter sales, stock, customers.' },
  { id: 'showroom', label: 'Showroom', blurb: 'Shop features plus a warehouse, for tiles, doors, appliances and similar.' },
];
export const isBusinessType = (v: unknown): v is BusinessType => v === 'restaurant' || v === 'shop' || v === 'showroom';
