import type { BusinessType } from './types';
/** What each business type gets. Kitchen and tables exist only for restaurants. */
export type Module = 'counter' | 'tables' | 'kitchen' | 'products' | 'customers' | 'staff' | 'dashboard' | 'warehouse' | 'documents' | 'settings' | 'jobs' | 'purchasing' | 'accounting';
const BASE: Module[] = ['counter', 'products', 'customers', 'staff', 'dashboard', 'settings', 'accounting'];
const TRADE: Module[] = [...BASE, 'documents', 'purchasing'];   // quotes and invoices
export const modulesFor = (t: BusinessType): Module[] => t === 'restaurant' ? [...BASE, 'tables', 'kitchen'] : t === 'showroom' ? [...TRADE, 'warehouse', 'jobs'] : TRADE;
export const BUSINESS_TYPES: { id: BusinessType; label: string; blurb: string }[] = [
  { id: 'restaurant', label: 'Restaurant or bar', blurb: 'Table orders, kitchen screen, counter sales.' },
  { id: 'shop', label: 'Shop', blurb: 'Counter sales, stock, customers.' },
  { id: 'showroom', label: 'Showroom', blurb: 'Shop features plus a warehouse, for tiles, doors, appliances and similar.' },
];
export const isBusinessType = (v: unknown): v is BusinessType => v === 'restaurant' || v === 'shop' || v === 'showroom';
