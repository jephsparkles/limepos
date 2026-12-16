import { describe, it, expect } from 'vitest';
import { computeTotals, nextDocNumber, statusAfterPayment, balanceOf } from './documents';
describe('documents maths', () => {
  it('adds in pesewas and applies each tax to the subtotal', () => {
    const t = computeTotals([{ qty: 3, unitPrice: 185 }, { qty: 1, unitPrice: 0.1 }, { qty: 1, unitPrice: 0.2 }], [{ name: 'VAT', rate: 15 }]);
    expect(t).toEqual({ subtotal: 555.3, taxes: [{ name: 'VAT', rate: 15, amount: 83.3 }], total: 638.6 });   // 83.295 rounds to 83.30
  });
  it('no taxes means total equals subtotal', () => expect(computeTotals([{ qty: 2, unitPrice: 10 }]).total).toBe(20));
  it('numbers continue from the highest existing, per kind', () => {
    expect(nextDocNumber('invoice', [])).toBe('INV-0001'); expect(nextDocNumber('invoice', ['INV-0001', 'INV-0009', 'QTE-0100'])).toBe('INV-0010'); expect(nextDocNumber('quote', ['INV-0009'])).toBe('QTE-0001');
  });
  it('status and balance follow payments', () => {
    expect(statusAfterPayment(100, 0)).toBe('unpaid'); expect(statusAfterPayment(100, 40)).toBe('part_paid'); expect(statusAfterPayment(100, 100)).toBe('paid'); expect(balanceOf(100, 40.5)).toBe(59.5);
  });
});
