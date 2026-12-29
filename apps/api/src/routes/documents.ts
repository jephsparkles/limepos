import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { computeTotals, lineTotal, nextCreditNumber, nextDocNumber, settle, toPesewas, fromPesewas, type Doc, type DocCredit, type DocLine, type Product, type StockMove, PAYMENT_METHODS } from '@limepos/shared';
import { require_, requireOrGrant } from '../auth';
import type { Ctx } from './ctx';

const lineSchema = z.object({ productId: z.string().max(80).optional(), description: z.string().trim().min(1).max(200).optional(), qty: z.number().positive().max(100000), unitPrice: z.number().nonnegative().max(10_000_000).optional() });
const createSchema = z.object({ kind: z.enum(['quote', 'invoice']), customerId: z.string().min(1).max(80), lines: z.array(lineSchema).min(1).max(100), notes: z.string().max(1000).optional(), dueAt: z.string().max(10).optional(), validUntil: z.string().max(10).optional(), deliveryAddress: z.string().trim().max(300).optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional(), fxRate: z.number().positive().max(100000).optional() });
const paySchema = z.object({ clientRef: z.string().min(8).max(80).optional(), amount: z.number().positive(), method: z.enum(PAYMENT_METHODS), reference: z.string().trim().max(80).optional() });
const dateOk = (d?: string) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d);

export function registerDocuments(app: Express, { repo, now, auth }: Ctx) {
  // Quotes and invoices are for management. An attendant gets in only when management has granted 'invoicing' on their staff record.
  const docAccess = (p: 'doc:read' | 'doc:write') => requireOrGrant(p, async s => { const m = await repo.getStaff(s.businessId, s.uid); return m && !m.disabled ? m.grants : undefined; });
  const stockMove = (productId: string, qty: number, by: string, note: string): StockMove => ({ id: randomUUID(), productId, kind: 'adjust', location: 'showroom', qty, note, by, at: now().toISOString() });

  /** Builds priced lines. Catalogue products default to their current price; free-text lines need a description and price. */
  async function buildLines(biz: string, raw: z.infer<typeof lineSchema>[], fxRate?: number): Promise<{ lines: DocLine[]; products: Map<string, Product> } | { error: string; productId?: string }> {
    const products = new Map((await repo.listProducts(biz)).map(p => [p.id, p])); const lines: DocLine[] = [];
    for (const l of raw) {
      const p = l.productId ? products.get(l.productId) : undefined;
      if (l.productId && !p) return { error: 'unknown_product', productId: l.productId };
      const unitPrice = l.unitPrice ?? p?.price; const description = l.description ?? (p ? [p.name, p.size, p.finish].filter(Boolean).join(' ') : undefined);
      if (unitPrice === undefined || !description) return { error: 'line_needs_price_and_description' };
      // With a currency, the price typed is in that currency; it is stored in GHS and the original is kept for printing.
      const ghs = fxRate && l.unitPrice !== undefined ? Math.round(unitPrice * fxRate * 100) / 100 : unitPrice;
      lines.push({ productId: p?.id, description, qty: l.qty, unitPrice: ghs, unit: p?.unit, lineTotal: lineTotal(l.qty, ghs), code: p?.sku, image: p?.image, unitPriceForeign: fxRate && l.unitPrice !== undefined ? unitPrice : undefined });
    }
    return { lines, products };
  }

  /** Invoices take stock out of the showroom when issued (quotes do not). Returns an error object if anything is short. */
  async function reserveStock(biz: string, lines: DocLine[], products: Map<string, Product>, uid: string, note: string, sign: 1 | -1) {
    const need = new Map<string, number>(); for (const l of lines) if (l.productId) need.set(l.productId, (need.get(l.productId) ?? 0) + l.qty);
    const touched: Product[] = [], moves: StockMove[] = [];
    for (const [id, qty] of need) {
      const p = products.get(id)!; if (!p.trackStock) continue;
      if (sign === -1 && p.stock < qty) return { error: 'insufficient_stock', productId: id, stock: p.stock };
      p.stock += sign * qty; touched.push(p); moves.push(stockMove(id, sign * qty, uid, note));
    }
    for (const p of touched) await repo.saveProduct(biz, p);
    if (moves.length) await repo.appendStockMoves(biz, moves);
    return null;
  }

  async function make(biz: string, s: { uid: string; name: string }, kind: Doc['kind'], d: { customerId: string; lines: DocLine[]; deliveryAddress?: string; fx?: Doc['fx']; notes?: string; dueAt?: string; validUntil?: string; quoteId?: string }, products: Map<string, Product>) {
    const business = await repo.getBusiness(biz); const customer = await repo.getCustomer(biz, d.customerId);
    if (!customer) return { error: 'customer_not_found' } as const;
    const all = await repo.listDocuments(biz); const totals = computeTotals(d.lines, business?.taxes ?? []);
    if (kind === 'invoice') { const short = await reserveStock(biz, d.lines, products, s.uid, 'invoice', -1); if (short) return short; }
    const doc: Doc = { id: randomUUID(), kind, number: nextDocNumber(kind, all.map(x => x.number)), status: kind === 'quote' ? 'open' : 'unpaid', customerId: customer.id, customerName: customer.name, customerPhone: customer.phone, customerEmail: customer.email, customerAddress: customer.address, deliveryAddress: d.deliveryAddress, fx: d.fx,
      lines: d.lines, ...totals, paid: 0, balance: totals.total, issuedAt: now().toISOString(), dueAt: d.dueAt, validUntil: d.validUntil, notes: d.notes, quoteId: d.quoteId, payments: [], createdBy: s.uid, createdByName: s.name };
    await repo.saveDocument(biz, doc); return doc;
  }

  app.get('/documents', auth, docAccess('doc:read'), async (q, r) => {
    const kind = q.query.kind, status = q.query.status, cust = q.query.customerId;
    r.json((await repo.listDocuments(q.session!.businessId)).filter(d => (!kind || d.kind === kind) && (!status || d.status === status) && (!cust || d.customerId === cust)).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).map(({ payments, ...x }) => ({ ...x, paymentCount: payments.length })));
  });
  app.get('/documents/:id', auth, docAccess('doc:read'), async (q, r) => { const d = await repo.getDocument(q.session!.businessId, q.params.id); d ? r.json(d) : r.status(404).json({ error: 'not_found' }); });

  app.post('/documents', auth, docAccess('doc:write'), async (q, r) => {
    const s = q.session!; const p = createSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    if (!dateOk(p.data.dueAt) || !dateOk(p.data.validUntil)) return r.status(400).json({ error: 'bad_date' });
    if ((p.data.currency === undefined) !== (p.data.fxRate === undefined)) return r.status(400).json({ error: 'currency_needs_rate' });
    const b = await buildLines(s.businessId, p.data.lines, p.data.fxRate); if ('error' in b) return r.status(409).json(b);
    const d = await make(s.businessId, s, p.data.kind, { ...p.data, fx: p.data.currency ? { currency: p.data.currency, rate: p.data.fxRate! } : undefined, lines: b.lines }, b.products);
    'error' in d ? r.status(409).json(d) : r.status(201).json(d);
  });

  // Accepting a quote creates the invoice from it. Prices are kept as quoted.
  app.post('/documents/:id/convert', auth, docAccess('doc:write'), async (q, r) => {
    const s = q.session!; const quote = await repo.getDocument(s.businessId, q.params.id);
    if (!quote) return r.status(404).json({ error: 'not_found' });
    if (quote.kind !== 'quote' || quote.status !== 'open') return r.status(409).json({ error: 'not_convertible' });
    const products = new Map((await repo.listProducts(s.businessId)).map(p => [p.id, p]));
    const inv = await make(s.businessId, s, 'invoice', { customerId: quote.customerId, lines: quote.lines, deliveryAddress: quote.deliveryAddress, fx: quote.fx, notes: quote.notes, quoteId: quote.id }, products);
    if ('error' in inv) return r.status(409).json(inv);
    quote.status = 'accepted'; quote.invoiceId = inv.id; await repo.saveDocument(s.businessId, quote);
    r.status(201).json(inv);
  });

  app.post('/documents/:id/payments', auth, require_('payment:record'), docAccess('doc:write'), async (q, r) => {
    const s = q.session!; const p = paySchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const d = await repo.getDocument(s.businessId, q.params.id); if (!d) return r.status(404).json({ error: 'not_found' });
    if (d.kind !== 'invoice' || d.status === 'void' || d.status === 'paid' || d.status === 'credited') return r.status(409).json({ error: 'not_payable' });
    if (p.data.method !== 'cash' && (p.data.reference?.length ?? 0) < 4) return r.status(400).json({ error: 'reference_required' });
    if (p.data.clientRef && d.payments.some(x => x.id === p.data.clientRef)) return r.status(200).json(d);   // retry of the same payment
    if (toPesewas(p.data.amount) > toPesewas(d.balance)) return r.status(409).json({ error: 'overpayment', due: d.balance });
    d.payments.push({ id: p.data.clientRef ?? randomUUID(), amount: p.data.amount, method: p.data.method, reference: p.data.reference, at: now().toISOString(), by: s.uid, byName: s.name });
    Object.assign(d, settle(d));
    await repo.saveDocument(s.businessId, d); r.status(201).json(d);
  });

  app.post('/documents/:id/void', auth, require_('doc:void'), async (q, r) => {
    const s = q.session!; const d = await repo.getDocument(s.businessId, q.params.id); if (!d) return r.status(404).json({ error: 'not_found' });
    if (d.status === 'void') return r.json(d);
    if (d.payments.length || d.credits?.length) return r.status(409).json({ error: 'has_payments' });   // refund first; money records are never erased
    if (d.kind === 'quote' && d.status === 'accepted') return r.status(409).json({ error: 'already_invoiced' });
    if (d.kind === 'invoice') { const products = new Map((await repo.listProducts(s.businessId)).map(p => [p.id, p])); await reserveStock(s.businessId, d.lines.filter(l => products.has(l.productId ?? '')), products, s.uid, `void ${d.number}`, 1); }
    d.status = 'void'; d.voidedAt = now().toISOString(); await repo.saveDocument(s.businessId, d); r.json(d);
  });

  // Returns: a credit note lowers what the customer owes. Stock goes back only if the goods are fit to resell.
  const creditSchema = z.object({ lines: z.array(z.object({ index: z.number().int().min(0), qty: z.number().positive() })).min(1).max(100), restock: z.boolean(), reason: z.string().trim().max(200).optional() });
  app.post('/documents/:id/credits', auth, require_('doc:credit'), async (q, r) => {
    const s = q.session!; const p = creditSchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const d = await repo.getDocument(s.businessId, q.params.id); if (!d) return r.status(404).json({ error: 'not_found' });
    if (d.kind !== 'invoice' || d.status === 'void' || d.status === 'credited') return r.status(409).json({ error: 'not_creditable' });
    const already = new Map<number, number>(); for (const c of d.credits ?? []) for (const l of c.lines) already.set(l.index, (already.get(l.index) ?? 0) + l.qty);
    const seen = new Set<number>(); const lines: DocCredit['lines'] = [];
    for (const l of p.data.lines) {
      const orig = d.lines[l.index]; if (!orig || seen.has(l.index)) return r.status(400).json({ error: 'bad_credit_line' }); seen.add(l.index);
      const left = orig.qty - (already.get(l.index) ?? 0); if (l.qty > left + 1e-9) return r.status(409).json({ error: 'credit_exceeds_invoice', index: l.index, left });
      lines.push({ index: l.index, description: orig.description, qty: l.qty, unitPrice: orig.unitPrice });
    }
    const t = computeTotals(lines, d.taxes.map(x => ({ name: x.name, rate: x.rate })));
    const all = await repo.listDocuments(s.businessId);
    const credit: DocCredit = { id: randomUUID(), number: nextCreditNumber(all.flatMap(x => (x.credits ?? []).map(c => c.number))), at: now().toISOString(), by: s.uid, byName: s.name, reason: p.data.reason, restock: p.data.restock, lines, subtotal: t.subtotal, taxes: t.taxes, amount: t.total };
    if (p.data.restock) {
      const products = new Map((await repo.listProducts(s.businessId)).map(x => [x.id, x]));
      await reserveStock(s.businessId, lines.map(l => ({ ...d.lines[l.index], qty: l.qty })).filter(l => products.has(l.productId ?? '')), products, s.uid, `return ${credit.number}`, 1);
    }
    d.credits = [...(d.credits ?? []), credit]; Object.assign(d, settle(d)); await repo.saveDocument(s.businessId, d); r.status(201).json(d);
  });

  // Refund money back to the customer. Only what has been overpaid after credit notes can be refunded.
  app.post('/documents/:id/refunds', auth, require_('payment:refund'), async (q, r) => {
    const s = q.session!; const p = paySchema.safeParse(q.body); if (!p.success) return r.status(400).json(p.error.flatten());
    const d = await repo.getDocument(s.businessId, q.params.id); if (!d) return r.status(404).json({ error: 'not_found' });
    if (p.data.method !== 'cash' && (p.data.reference?.length ?? 0) < 4) return r.status(400).json({ error: 'reference_required' });
    d.refunds ??= []; if (p.data.clientRef && d.refunds.some(x => x.id === p.data.clientRef)) return r.status(200).json(d);
    Object.assign(d, settle(d)); if (toPesewas(p.data.amount) > toPesewas(d.refundable ?? 0)) return r.status(409).json({ error: 'refund_exceeds_credit', refundable: d.refundable });
    d.refunds.push({ id: p.data.clientRef ?? randomUUID(), amount: p.data.amount, method: p.data.method, reference: p.data.reference, at: now().toISOString(), by: s.uid, byName: s.name });
    Object.assign(d, settle(d)); await repo.saveDocument(s.businessId, d); r.status(201).json(d);
  });
}
