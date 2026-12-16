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

import { settle, isOverdue } from './documents';
describe('settle', () => {
  const pay = (a: number) => ({ id: 'x', amount: a, method: 'cash' as const, at: '', by: '', byName: '' });
  it('credit note lowers what is owed; overpayment becomes refundable', () => {
    expect(settle({ total: 100, status: 'unpaid', payments: [pay(100)], credits: [{ amount: 40 } as never] })).toMatchObject({ credited: 40, paid: 100, balance: 0, refundable: 40, status: 'paid' });
  });
  it('refund brings money back to what is owed', () => {
    expect(settle({ total: 100, status: 'paid', payments: [pay(100)], credits: [{ amount: 40 } as never], refunds: [pay(40)] })).toMatchObject({ paid: 60, refundable: 0, balance: 0, status: 'paid' });
  });
  it('fully credited unpaid invoice is credited; void stays void', () => {
    expect(settle({ total: 100, status: 'unpaid', payments: [], credits: [{ amount: 100 } as never] }).status).toBe('credited'); expect(settle({ total: 100, status: 'void', payments: [] }).status).toBe('void');
  });
  it('overdue only when past due with a balance', () => {
    expect(isOverdue({ kind: 'invoice', status: 'unpaid', balance: 5, dueAt: '2026-12-01' }, '2026-12-16')).toBe(true); expect(isOverdue({ kind: 'invoice', status: 'paid', balance: 0, dueAt: '2026-12-01' }, '2026-12-16')).toBe(false); expect(isOverdue({ kind: 'invoice', status: 'unpaid', balance: 5, dueAt: '2026-12-16' }, '2026-12-16')).toBe(false);
  });
});
