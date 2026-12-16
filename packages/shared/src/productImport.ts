import type { Product, Unit } from './types';
import { toCsv } from './csv';

export const IMPORT_HEADERS = ['sku', 'name', 'category', 'group', 'size', 'finish', 'unit', 'm2_per_box', 'price', 'cost_price', 'stock', 'warehouse_stock', 'low_stock_at', 'track_stock', 'available'] as const;
export const UNITS: Unit[] = ['each', 'box', 'piece', 'set', 'pair'];
export const MAX_IMPORT_ROWS = 2000;
export const PRODUCT_TEMPLATE_CSV = toCsv([
  [...IMPORT_HEADERS],
  ['TILE-6060-MAT', 'Marble Porcelain Tile', 'Tiles', 'Marble Porcelain', '60x60cm', 'Matt', 'box', '1.44', '185', '120', '40', '300', '10', 'yes', 'yes'],
  ['TILE-6060-GLS', 'Marble Porcelain Tile', 'Tiles', 'Marble Porcelain', '60x60cm', 'Glossy', 'box', '1.44', '195', '128', '25', '180', '10', 'yes', 'yes'],
  ['DOOR-PAN-WHT', 'Panel Door', 'Doors', '', '2100x900mm', 'White', 'each', '', '1450', '980', '6', '14', '2', 'yes', 'yes'],
]);

export type ProductDraft = Omit<Product, 'id'>;
export interface RowIssue { row: number; field: string; message: string }
export interface ImportPlan {
  creates: ProductDraft[];
  updates: { id: string; sku: string; patch: Partial<ProductDraft>; row: number }[];
  errors: RowIssue[]; warnings: RowIssue[];
}

const money = (s: string): number | null => { const t = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s; return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null; };
const whole = (s: string): number | null => /^\d+$/.test(s) ? Number(s) : null;
const bool = (s: string): boolean | null => { const v = s.toLowerCase(); return ['yes', 'y', 'true', '1'].includes(v) ? true : ['no', 'n', 'false', '0'].includes(v) ? false : null; };

/** Validates rows and decides create vs update by SKU (case-insensitive). A blank cell on an existing product means "leave unchanged".
 *  Pure function: the web app runs it for the preview, the API runs it again as the authority. `rowNumbers` are spreadsheet rows. */
export function planImport(rows: Record<string, string>[], existing: Product[] = [], rowNumbers?: number[]): ImportPlan {
  const plan: ImportPlan = { creates: [], updates: [], errors: [], warnings: [] };
  const bySku = new Map(existing.filter(p => p.sku).map(p => [p.sku!.toLowerCase(), p]));
  const seen = new Map<string, number>();
  rows.forEach((r, idx) => {
    const row = rowNumbers?.[idx] ?? idx + 2; const err = (field: string, message: string) => plan.errors.push({ row, field, message });
    const g = (k: string) => (r[k] ?? '').trim();
    const sku = g('sku');
    if (!sku) return err('sku', 'SKU is required. It is how the import finds the product again.');
    if (!/^[A-Za-z0-9._\-/]{1,40}$/.test(sku)) return err('sku', 'SKU can use letters, numbers and . _ - / only (max 40).');
    const key = sku.toLowerCase();
    if (seen.has(key)) return err('sku', `Same SKU as row ${seen.get(key)}. Each SKU can appear once.`);
    seen.set(key, row);
    const found = bySku.get(key); const before = plan.errors.length;
    const d: Partial<ProductDraft> = { sku };

    const text = (k: string, max: number, field: keyof ProductDraft, required: boolean) => {
      const v = g(k); if (!v) { if (required && !found) err(k, `${k} is required for a new product.`); return; }
      if (v.length > max) return err(k, `${k} is too long (max ${max}).`); (d as Record<string, unknown>)[field] = v;
    };
    text('name', 120, 'name', true); text('category', 60, 'category', true); text('group', 60, 'group', false); text('size', 60, 'size', false); text('finish', 60, 'finish', false);

    const unitRaw = g('unit').toLowerCase();
    if (unitRaw) { if (!UNITS.includes(unitRaw as Unit)) err('unit', `unit must be one of: ${UNITS.join(', ')}.`); else d.unit = unitRaw as Unit; }
    const unit: Unit = d.unit ?? found?.unit ?? 'each';

    const m2 = g('m2_per_box');
    if (m2) { const n = Number(m2); if (!(n > 0) || n > 20 || !Number.isFinite(n)) err('m2_per_box', 'm2_per_box must be a number above 0, like 1.44.'); else if (unit !== 'box') err('m2_per_box', 'm2_per_box only applies when unit is box.'); else d.m2PerBox = Math.round(n * 10000) / 10000; }

    const num = (k: string, f: (s: string) => number | null, field: keyof ProductDraft, required: boolean, hint: string) => {
      const v = g(k); if (!v) { if (required && !found) err(k, `${k} is required for a new product.`); return; }
      const n = f(v); if (n === null) return err(k, `${k} must be ${hint}.`); (d as Record<string, unknown>)[field] = n;
    };
    num('price', money, 'price', true, 'an amount like 185 or 185.50'); num('cost_price', money, 'costPrice', false, 'an amount like 120 or 120.50');
    num('stock', whole, 'stock', false, 'a whole number'); num('warehouse_stock', whole, 'warehouseStock', false, 'a whole number'); num('low_stock_at', whole, 'lowStockAt', false, 'a whole number');
    for (const [k, field] of [['track_stock', 'trackStock'], ['available', 'available']] as const) { const v = g(k); if (!v) continue; const b = bool(v); if (b === null) err(k, `${k} must be yes or no.`); else d[field] = b; }

    if (plan.errors.length > before) return;
    const price = d.price ?? found?.price, cost = d.costPrice ?? found?.costPrice;
    if (price !== undefined && cost !== undefined && cost > price) plan.warnings.push({ row, field: 'cost_price', message: 'Cost is higher than the selling price. Check these.' });
    if (found) { const { sku: _s, ...patch } = d; plan.updates.push({ id: found.id, sku: found.sku!, patch, row }); }
    else plan.creates.push({ trackStock: true, stock: 0, warehouseStock: 0, costPrice: 0, lowStockAt: 5, available: true, unit: 'each', ...d } as ProductDraft);
  });
  return plan;
}
