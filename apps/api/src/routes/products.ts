import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { planImport, MAX_IMPORT_ROWS, type Product, type StockMove } from '@limepos/shared';
import { require_ } from '../auth';
import type { Ctx } from './ctx';

const fields = z.object({
  name: z.string().min(1).max(120), category: z.string().min(1).max(60), price: z.number().nonnegative(),
  costPrice: z.number().nonnegative().optional(), trackStock: z.boolean().optional(), stock: z.number().int().nonnegative().optional(),
  warehouseStock: z.number().int().nonnegative().optional(), lowStockAt: z.number().int().nonnegative().optional(), available: z.boolean().optional(),
  sku: z.string().regex(/^[A-Za-z0-9._\-/]{1,40}$/).optional(), group: z.string().max(60).optional(), size: z.string().max(60).optional(), finish: z.string().max(60).optional(),
  image: z.string().max(100_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).or(z.literal('')).optional(), unit: z.enum(['each', 'box', 'piece', 'set', 'pair']).optional(), m2PerBox: z.number().positive().max(20).optional(),
});
const patchSchema = fields.partial().extend({ reason: z.string().max(140).optional() });
const importSchema = z.object({ rows: z.array(z.record(z.string())).max(MAX_IMPORT_ROWS), rowNumbers: z.array(z.number().int()).optional(), dryRun: z.boolean().optional() });
const transferSchema = z.object({ qty: z.number().int().positive(), from: z.enum(['warehouse', 'showroom']) });
const DEFAULTS = { costPrice: 0, trackStock: true, stock: 0, warehouseStock: 0, lowStockAt: 5, available: true, unit: 'each' as const };

export function registerProducts(app: Express, { repo, now, auth }: Ctx) {
  const move = (productId: string, kind: StockMove['kind'], location: 'showroom' | 'warehouse', qty: number, by: string, note?: string): StockMove => ({ id: randomUUID(), productId, kind, location, qty, note, by, at: now().toISOString() });
  const skuTaken = async (biz: string, sku: string | undefined, selfId?: string) => !!sku && (await repo.listProducts(biz)).some(p => p.sku?.toLowerCase() === sku.toLowerCase() && p.id !== selfId);
  const badTile = (p: Pick<Product, 'unit' | 'm2PerBox'>) => p.m2PerBox !== undefined && p.unit !== 'box';

  app.get('/products', auth, async (q, r) => r.json(await repo.listProducts(q.session!.businessId)));

  app.post('/products', auth, require_('product:write'), async (q, r) => {
    const s = q.session!; const p = fields.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const prod: Product = { ...DEFAULTS, ...stripUndefined(p.data), id: randomUUID() }; if (!prod.image) delete prod.image;
    if (badTile(prod)) return r.status(400).json({ error: 'm2_needs_box' });
    if (await skuTaken(s.businessId, prod.sku)) return r.status(409).json({ error: 'sku_taken', sku: prod.sku });
    await repo.saveProduct(s.businessId, prod);
    const moves = [prod.stock && move(prod.id, 'adjust', 'showroom', prod.stock, s.uid, 'opening stock'), prod.warehouseStock && move(prod.id, 'adjust', 'warehouse', prod.warehouseStock, s.uid, 'opening stock')].filter(Boolean) as StockMove[];
    if (moves.length) await repo.appendStockMoves(s.businessId, moves);
    r.status(201).json(prod);
  });

  app.patch('/products/:id', auth, require_('product:write'), async (q, r) => {
    const s = q.session!; const p = patchSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const cur = await repo.getProduct(s.businessId, q.params.id); if (!cur) return r.status(404).json({ error: 'not_found' });
    const { reason, ...patch } = p.data; const next: Product = { ...cur, ...stripUndefined(patch) };
    if (!next.image) delete next.image;   // empty means remove
    if (badTile(next)) return r.status(400).json({ error: 'm2_needs_box' });
    if (await skuTaken(s.businessId, next.sku, cur.id)) return r.status(409).json({ error: 'sku_taken', sku: next.sku });
    await repo.saveProduct(s.businessId, next);
    const moves: StockMove[] = [];
    if (next.stock !== cur.stock) moves.push(move(cur.id, 'adjust', 'showroom', next.stock - cur.stock, s.uid, reason || 'manual edit'));
    if ((next.warehouseStock ?? 0) !== (cur.warehouseStock ?? 0)) moves.push(move(cur.id, 'adjust', 'warehouse', (next.warehouseStock ?? 0) - (cur.warehouseStock ?? 0), s.uid, reason || 'manual edit'));
    if (moves.length) await repo.appendStockMoves(s.businessId, moves);
    r.json(next);
  });

  app.post('/products/:id/transfer', auth, require_('stock:transfer'), async (q, r) => {
    const s = q.session!; const t = transferSchema.safeParse(q.body); if (!t.success) return r.status(400).json(t.error.flatten());
    const p = await repo.getProduct(s.businessId, q.params.id); if (!p) return r.status(404).json({ error: 'not_found' });
    const fromKey = t.data.from === 'warehouse' ? 'warehouseStock' : 'stock', toKey = t.data.from === 'warehouse' ? 'stock' : 'warehouseStock';
    const have = (p[fromKey] ?? 0) as number; if (have < t.data.qty) return r.status(409).json({ error: 'insufficient_stock', stock: have, location: t.data.from });
    p[fromKey] = have - t.data.qty; p[toKey] = ((p[toKey] ?? 0) as number) + t.data.qty;
    const to = t.data.from === 'warehouse' ? 'showroom' : 'warehouse';
    await repo.saveProduct(s.businessId, p);
    await repo.appendStockMoves(s.businessId, [move(p.id, 'transfer', t.data.from, -t.data.qty, s.uid, `to ${to}`), move(p.id, 'transfer', to, t.data.qty, s.uid, `from ${t.data.from}`)]);
    r.json(p);
  });

  app.get('/products/:id/moves', auth, require_('product:write'), async (q, r) => r.json((await repo.listStockMoves(q.session!.businessId, q.params.id)).sort((a, b) => b.at.localeCompare(a.at))));

  // Bulk import. The browser previews with the same validator; this endpoint is the authority and re-checks everything.
  app.post('/products/import', auth, require_('product:write'), async (q, r) => {
    const s = q.session!; const b = importSchema.safeParse(q.body);
    if (!b.success) return r.status(400).json({ error: 'bad_import', detail: b.error.flatten(), max: MAX_IMPORT_ROWS });
    const existing = await repo.listProducts(s.businessId); const plan = planImport(b.data.rows, existing, b.data.rowNumbers);
    const summary = { creates: plan.creates.length, updates: plan.updates.length, errors: plan.errors, warnings: plan.warnings };
    if (b.data.dryRun) return r.json(summary);
    if (plan.errors.length) return r.status(422).json({ error: 'import_has_errors', ...summary });
    const byId = new Map(existing.map(p => [p.id, p])); const out: Product[] = []; const moves: StockMove[] = [];
    for (const d of plan.creates) { const prod: Product = { ...d, id: randomUUID() }; out.push(prod); if (prod.stock) moves.push(move(prod.id, 'import', 'showroom', prod.stock, s.uid)); if (prod.warehouseStock) moves.push(move(prod.id, 'import', 'warehouse', prod.warehouseStock, s.uid)); }
    for (const u of plan.updates) {
      const cur = byId.get(u.id)!; const next: Product = { ...cur, ...u.patch }; out.push(next);
      if (next.stock !== cur.stock) moves.push(move(cur.id, 'import', 'showroom', next.stock - cur.stock, s.uid));
      if ((next.warehouseStock ?? 0) !== (cur.warehouseStock ?? 0)) moves.push(move(cur.id, 'import', 'warehouse', (next.warehouseStock ?? 0) - (cur.warehouseStock ?? 0), s.uid));
    }
    await repo.saveProducts(s.businessId, out); if (moves.length) await repo.appendStockMoves(s.businessId, moves);
    r.json({ created: plan.creates.length, updated: plan.updates.length, warnings: plan.warnings });
  });
}
const stripUndefined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
