import { describe, it, expect } from 'vitest';
import { csvToObjects, parseCsv, toCsv } from './csv';
import { planImport, PRODUCT_TEMPLATE_CSV } from './productImport';
import { boxesForArea, pricePerM2 } from './area';
import { modulesFor } from './modules';
import { normalizePhone } from './phone';
import type { Product } from './types';

const existing: Product[] = [{ id: 'p1', sku: 'TILE-6060-MAT', name: 'Marble Porcelain Tile', category: 'Tiles', unit: 'box', m2PerBox: 1.44, price: 180, costPrice: 120, trackStock: true, stock: 10, warehouseStock: 5, lowStockAt: 5, available: true }];
describe('csv', () => {
  it('handles quotes, commas, CRLF, BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    expect(toCsv([['a,b', 'c']])).toBe('"a,b",c\r\n');
  });
  it('maps headers loosely and keeps spreadsheet row numbers, skipping blank rows', () => {
    const r = csvToObjects('SKU, Cost Price\nA1,5\n,\nB2,7\n'); expect(r.headers).toEqual(['sku', 'cost_price']); expect(r.rowNumbers).toEqual([2, 4]);
  });
});
describe('planImport', () => {
  it('the shipped template is valid: 2 tile updates/creates + a door', () => {
    const { rows, rowNumbers } = csvToObjects(PRODUCT_TEMPLATE_CSV); const p = planImport(rows, existing, rowNumbers);
    expect(p.errors).toEqual([]); expect(p.updates).toHaveLength(1); expect(p.creates).toHaveLength(2);
    expect(p.creates[0]).toMatchObject({ sku: 'TILE-6060-GLS', unit: 'box', m2PerBox: 1.44, price: 195, stock: 25, warehouseStock: 180 });
  });
  it('blank cells leave an existing product unchanged; set cells overwrite', () => {
    const p = planImport([{ sku: 'tile-6060-mat', price: '190', stock: '' }], existing); expect(p.updates[0].patch).toEqual({ price: 190 });
  });
  it('reports every problem with row and field, never a vague failure', () => {
    const p = planImport([{ sku: '', name: 'x' }, { sku: 'A B', name: 'x' }, { sku: 'N1', name: 'n', category: 'c', price: 'abc' }, { sku: 'N2', name: 'n', category: 'c', price: '5', stock: '1.5' },
      { sku: 'N3', name: 'n', category: 'c', price: '5', unit: 'each', m2_per_box: '1.2' }, { sku: 'N4', name: 'n', category: 'c', price: '5', unit: 'crate' }, { sku: 'N1', name: 'dup', category: 'c', price: '1' }, { sku: 'N5', name: 'n' }, { sku: 'N6', name: 'n', category: 'c', price: '5', track_stock: 'maybe' }]);
    expect(p.errors.map(e => `${e.row}:${e.field}`)).toEqual(['2:sku', '3:sku', '4:price', '5:stock', '6:m2_per_box', '7:unit', '8:sku', '9:category', '9:price', '10:track_stock']);
    expect(p.creates).toHaveLength(0);
  });
  it('warns when cost exceeds price; accepts 1,200.50 style amounts', () => {
    const p = planImport([{ sku: 'W1', name: 'n', category: 'c', price: '1,200.50', cost_price: '1,500' }]); expect(p.creates[0].price).toBe(1200.5); expect(p.warnings).toHaveLength(1);
  });
});
describe('tiles', () => {
  it('rounds up to whole boxes, with waste allowance', () => {
    expect(boxesForArea(20, 1.44)).toEqual({ boxes: 14, coveredM2: 20.16 }); expect(boxesForArea(1.44, 1.44)?.boxes).toBe(1); expect(boxesForArea(20, 1.44, 10)?.boxes).toBe(16); expect(boxesForArea(0, 1.44)).toBeNull();
    expect(pricePerM2(185, 1.44)).toBe(128.47); expect(pricePerM2(185)).toBeNull();
  });
});
describe('modules and phone', () => {
  it('kitchen and tables are restaurant-only', () => {
    expect(modulesFor('restaurant')).toEqual(expect.arrayContaining(['kitchen', 'tables'])); expect(modulesFor('showroom')).not.toContain('kitchen'); expect(modulesFor('showroom')).toContain('warehouse'); expect(modulesFor('shop')).not.toContain('tables');
  });
  it('normalises Ghana numbers', () => { expect(normalizePhone('024 555 0142')).toEqual({ ok: true, value: '+233245550142' }); expect(normalizePhone('12').ok).toBe(false); });
});
