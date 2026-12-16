import { describe, it, expect } from 'vitest';
import { orderTotal, changeDue } from './money';
import { can } from './permissions';
describe('money', () => {
  it('sums without float drift', () => { expect(orderTotal([{ qty: 3, unitPrice: 0.1 }, { qty: 1, unitPrice: 0.2 }])).toBe(0.5); });
  it('matches the mockup basket', () => {
    expect(orderTotal([{ qty: 2, unitPrice: 12 }, { qty: 3, unitPrice: 15 }, { qty: 1, unitPrice: 37 }])).toBe(106);
    expect(changeDue(106, 150)).toBe(44);
  });
});
describe('permissions', () => {
  it('attendants cannot void or refund', () => { expect(can('attendant', 'order:void')).toBe(false); expect(can('attendant', 'payment:refund')).toBe(false); });
  it('managers can', () => { expect(can('manager', 'order:void')).toBe(true); });
});
