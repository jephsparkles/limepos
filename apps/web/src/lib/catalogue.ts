import type { Product } from '@limepos/shared';
export const CACHE = 'limepos.products.v1';
export const readCatalogue = (): Product[] => { try { return JSON.parse(localStorage.getItem(CACHE) ?? '[]'); } catch { return []; } };
export const writeCatalogue = (p: Product[]) => { try { localStorage.setItem(CACHE, JSON.stringify(p)); } catch { /* cache is optional */ } };
export const cachedName = (id: string) => readCatalogue().find(p => p.id === id)?.name ?? 'an item';
/** "60x60cm · Matt": the size/finish part of a product's name, empty for plain items. */
export const variantOf = (p: Pick<Product, 'size' | 'finish'>) => [p.size, p.finish].filter(Boolean).join(' · ');
