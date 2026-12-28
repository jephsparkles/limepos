import { describe, it, expect } from 'vitest';
import { docHtml } from './printDoc';
const biz = { id: 'b', name: 'Tile <Hub>', type: 'showroom', createdAt: '', paymentInfo: 'MoMo 024' } as never;
const doc = { id: 'd', kind: 'invoice', number: 'INV-0001', status: 'part_paid', customerId: 'c', customerName: '<script>alert(1)</script>', lines: [{ description: 'Tile', qty: 2, unitPrice: 10, lineTotal: 20, unit: 'box' }], subtotal: 20, taxes: [{ name: 'VAT', rate: 15, amount: 3 }], total: 23, paid: 10, balance: 13, issuedAt: '2026-12-16T10:00:00Z', payments: [{ id: 'p', amount: 10, method: 'cash', at: '2026-12-16T10:00:00Z', by: 'u', byName: 'U' }], createdBy: 'u', createdByName: 'U' } as never;
describe('printable invoice', () => {
  it('escapes user-supplied text', () => { const h = docHtml(doc, biz); expect(h).not.toContain('<script>alert(1)'); expect(h).toContain('&lt;script&gt;'); expect(h).toContain('Tile &lt;Hub&gt;'); });
  it('shows totals, payments, balance and how to pay', () => { const h = docHtml(doc, biz); for (const x of ['INV-0001', 'PART PAID', 'VAT (15%)', 'GHS 23.00', 'GHS 13.00', 'MoMo 024']) expect(h).toContain(x); });
});
describe('proforma in another currency', () => {
  const fxDoc = { ...(doc as object), kind: 'quote', number: 'QTE-0007', status: 'open', fx: { currency: 'USD', rate: 12.5 }, deliveryAddress: 'Site 4, Tema', lines: [{ description: 'Steel sink', qty: 2, unitPrice: 4583.25, unitPriceForeign: 366.66, lineTotal: 9166.5, code: 'SINK-1' }], subtotal: 9166.5, taxes: [{ name: 'VAT', rate: 15, amount: 1374.98 }], total: 10541.48, payments: [] } as never;
  it('shows foreign prices, the rate, delivery address and the amount due in cedis', () => { const h = docHtml(fxDoc, biz); for (const x of ['PROFORMA INVOICE', 'UNIT PRICE (USD)', '366.66', '733.32', '1 USD = GHS 12.5', 'Site 4, Tema', 'SINK-1', 'GHS 10,541.48', 'TERMS &amp; CONDITIONS']) expect(h).toContain(x); });
});
