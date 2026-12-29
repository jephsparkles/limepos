import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { CURRENCIES, averageCost, modulesFor, nextPoNumber, poBalance, poCompute, poStatusFor, toPesewas, type POLine, type PurchaseOrder, type StockMove, type Supplier, PAYMENT_METHODS } from '@limepos/shared';
import { require_ } from '../auth';
import type { Ctx } from './ctx';

const supplierSchema = z.object({ sourcing: z.enum(['local', 'foreign']).optional(), name: z.string().trim().min(1).max(120), contact: z.string().trim().max(80).optional(), phone: z.string().trim().max(30).optional(), email: z.string().trim().email().max(120).optional().or(z.literal('')), address: z.string().trim().max(300).optional(), notes: z.string().trim().max(1000).optional() });
const lineSchema = z.object({ productId: z.string().max(80).optional(), description: z.string().trim().min(1).max(200).optional(), qty: z.number().positive().max(1_000_000), unitCost: z.number().nonnegative().max(10_000_000) });
const money = z.number().nonnegative().max(10_000_000);
const poSchema = z.object({ supplierId: z.string().min(1).max(80), sourcing: z.enum(['local', 'foreign']).default('local'), lines: z.array(lineSchema).min(1).max(100), otherCharges: money.optional(),
  currency: z.enum(CURRENCIES).optional(), fxRate: z.number().positive().max(100_000).optional(), freight: money.optional(), duty: money.optional(), clearing: money.optional(), shipRef: z.string().trim().max(80).optional(), expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), notes: z.string().trim().max(1000).optional() });
const receiveSchema = z.object({ clientRef: z.string().min(8).max(80).optional(), location: z.enum(['warehouse', 'showroom']).optional(), note: z.string().trim().max(300).optional(), lines: z.array(z.object({ index: z.number().int().min(0), qty: z.number().positive() })).min(1).max(100) });
const paySchema = z.object({ clientRef: z.string().min(8).max(80).optional(), amount: z.number().positive(), method: z.enum(PAYMENT_METHODS), reference: z.string().trim().max(80).optional() });

export function registerPurchasing(app: Express, { repo, now, auth }: Ctx) {
  app.get('/suppliers', auth, require_('purchase:read'), async (q, r) => r.json((await repo.listSuppliers(q.session!.businessId)).sort((a, b) => a.name.localeCompare(b.name))));
  app.post('/suppliers', auth, require_('purchase:write'), async (q, r) => {
    const p = supplierSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const s: Supplier = { ...p.data, email: p.data.email || undefined, id: randomUUID(), createdAt: now().toISOString(), createdBy: q.session!.uid };
    await repo.saveSupplier(q.session!.businessId, s); r.status(201).json(s);
  });
  app.patch('/suppliers/:id', auth, require_('purchase:write'), async (q, r) => {
    const p = supplierSchema.partial().safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const cur = await repo.getSupplier(q.session!.businessId, q.params.id); if (!cur) return r.status(404).json({ error: 'not_found' });
    const next = { ...cur, ...Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined)) } as Supplier; if (!next.email) delete next.email;
    await repo.saveSupplier(q.session!.businessId, next); r.json(next);
  });

  app.get('/purchase-orders', auth, require_('purchase:read'), async (q, r) => {
    const { status, supplierId } = q.query as Record<string, string | undefined>;
    r.json((await repo.listPurchaseOrders(q.session!.businessId)).filter(p => (!status || p.status === status) && (!supplierId || p.supplierId === supplierId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });
  app.get('/purchase-orders/:id', auth, require_('purchase:read'), async (q, r) => { const p = await repo.getPurchaseOrder(q.session!.businessId, q.params.id); p ? r.json(p) : r.status(404).json({ error: 'not_found' }); });

  app.post('/purchase-orders', auth, require_('purchase:write'), async (q, r) => {
    const s = q.session!; const p = poSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const sup = await repo.getSupplier(s.businessId, p.data.supplierId); if (!sup) return r.status(409).json({ error: 'supplier_not_found' });
    const products = new Map((await repo.listProducts(s.businessId)).map(x => [x.id, x])); const lines: POLine[] = [];
    for (const l of p.data.lines) {
      const prod = l.productId ? products.get(l.productId) : undefined; if (l.productId && !prod) return r.status(409).json({ error: 'unknown_product', productId: l.productId });
      const description = l.description ?? (prod ? [prod.name, prod.size, prod.finish].filter(Boolean).join(' ') : undefined); if (!description) return r.status(400).json({ error: 'line_needs_price_and_description' });
      lines.push({ productId: prod?.id, description, qty: l.qty, unitCost: l.unitCost, received: 0, lineTotal: 0 });
    }
    const foreign = p.data.sourcing === 'foreign';
    if (foreign && (!p.data.currency || !p.data.fxRate)) return r.status(400).json({ error: 'foreign_needs_currency_and_rate' });
    const terms = foreign ? { currency: p.data.currency!, fxRate: p.data.fxRate!, freight: p.data.freight ?? 0, duty: p.data.duty ?? 0, clearing: p.data.clearing ?? 0, shipRef: p.data.shipRef || undefined } : undefined;
    const calc = poCompute({ lines: lines.map(l => ({ qty: l.qty, unitCost: l.unitCost })), fxRate: terms?.fxRate, otherCharges: p.data.otherCharges, freight: terms?.freight, duty: terms?.duty, clearing: terms?.clearing });
    lines.forEach((l, k) => { l.lineTotal = calc.lines[k].lineTotal; l.unitLanded = calc.lines[k].unitLanded; });
    const total = calc.total;
    const po: PurchaseOrder = { id: randomUUID(), number: nextPoNumber((await repo.listPurchaseOrders(s.businessId)).map(x => x.number)), status: 'ordered', supplierId: sup.id, supplierName: sup.name, sourcing: p.data.sourcing, foreign: terms, lines, otherCharges: p.data.otherCharges ?? 0, total, paid: 0, balance: total,
      expectedDate: p.data.expectedDate, notes: p.data.notes, receipts: [], payments: [], createdAt: now().toISOString(), createdBy: s.uid, createdByName: s.name };
    await repo.savePurchaseOrder(s.businessId, po); r.status(201).json(po);
  });

  // Receiving goods puts them in stock, never more than was ordered, and re-averages the product's cost price.
  app.post('/purchase-orders/:id/receive', auth, require_('purchase:write'), async (q, r) => {
    const s = q.session!; const p = receiveSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const po = await repo.getPurchaseOrder(s.businessId, q.params.id); if (!po) return r.status(404).json({ error: 'not_found' });
    if (po.status === 'cancelled' || po.status === 'received') return r.status(409).json({ error: 'not_receivable' });
    if (p.data.clientRef && po.receipts.some(x => x.id === p.data.clientRef)) return r.status(200).json(po);   // retry of the same delivery
    const biz = await repo.getBusiness(s.businessId); const hasWarehouse = !biz || modulesFor(biz.type).includes('warehouse');
    const location = hasWarehouse ? (p.data.location ?? 'warehouse') : 'showroom';
    const seen = new Set<number>();
    for (const l of p.data.lines) {
      const orig = po.lines[l.index]; if (!orig || seen.has(l.index)) return r.status(400).json({ error: 'bad_receive_line' }); seen.add(l.index);
      if (l.qty > orig.qty - orig.received + 1e-9) return r.status(409).json({ error: 'receive_exceeds_order', index: l.index, left: orig.qty - orig.received });
    }
    const products = new Map((await repo.listProducts(s.businessId)).map(x => [x.id, x])); const moves: StockMove[] = [];
    for (const l of p.data.lines) {
      const line = po.lines[l.index]; line.received += l.qty; const prod = line.productId ? products.get(line.productId) : undefined; if (!prod) continue;
      prod.sourcing = po.sourcing ?? 'local';
      if (prod.trackStock) {
        prod.costPrice = averageCost(prod.stock + (prod.warehouseStock ?? 0), prod.costPrice, l.qty, line.unitLanded ?? line.unitCost);   // landed cost: goods plus freight, duty and other charges
        if (location === 'warehouse') prod.warehouseStock = (prod.warehouseStock ?? 0) + l.qty; else prod.stock += l.qty;
        moves.push({ id: randomUUID(), productId: prod.id, kind: 'receive', location, qty: l.qty, note: po.number, by: s.uid, at: now().toISOString() });
      } else prod.costPrice = line.unitLanded ?? line.unitCost;
      await repo.saveProduct(s.businessId, prod);
    }
    if (moves.length) await repo.appendStockMoves(s.businessId, moves);
    po.receipts.push({ id: p.data.clientRef ?? randomUUID(), at: now().toISOString(), by: s.uid, byName: s.name, location, note: p.data.note, lines: p.data.lines });
    po.status = poStatusFor(po.lines); await repo.savePurchaseOrder(s.businessId, po); r.status(201).json(po);
  });

  // Money out. Owner only. Recorded, never edited.
  app.post('/purchase-orders/:id/payments', auth, require_('purchase:pay'), async (q, r) => {
    const s = q.session!; const p = paySchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const po = await repo.getPurchaseOrder(s.businessId, q.params.id); if (!po) return r.status(404).json({ error: 'not_found' });
    if (po.status === 'cancelled') return r.status(409).json({ error: 'not_payable' });
    if (p.data.method !== 'cash' && (p.data.reference?.length ?? 0) < 4) return r.status(400).json({ error: 'reference_required' });
    if (p.data.clientRef && po.payments.some(x => x.id === p.data.clientRef)) return r.status(200).json(po);
    if (toPesewas(p.data.amount) > toPesewas(po.balance)) return r.status(409).json({ error: 'overpayment', due: po.balance });
    po.payments.push({ id: p.data.clientRef ?? randomUUID(), amount: p.data.amount, method: p.data.method, reference: p.data.reference, at: now().toISOString(), by: s.uid, byName: s.name });
    po.balance = poBalance(po.total, po.payments); po.paid = Math.round((po.total - po.balance) * 100) / 100;
    await repo.savePurchaseOrder(s.businessId, po); r.status(201).json(po);
  });

  app.post('/purchase-orders/:id/cancel', auth, require_('purchase:write'), async (q, r) => {
    const s = q.session!; const po = await repo.getPurchaseOrder(s.businessId, q.params.id); if (!po) return r.status(404).json({ error: 'not_found' });
    if (po.status === 'cancelled') return r.json(po);
    if (po.receipts.length || po.payments.length) return r.status(409).json({ error: 'po_has_activity' });   // goods or money already moved
    po.status = 'cancelled'; await repo.savePurchaseOrder(s.businessId, po); r.json(po);
  });
}
