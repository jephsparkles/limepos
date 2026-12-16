import { describe, it, expect } from 'vitest';
import { poTotal, nextPoNumber, poStatusFor, poBalance, averageCost } from './purchasing';
describe('purchasing maths', () => {
  it('totals lines plus freight in pesewas', () => expect(poTotal([{ qty: 100, unitCost: 120.5 }, { qty: 3, unitCost: 0.1 }], 250)).toBe(12300.3));
  it('numbers continue', () => { expect(nextPoNumber([])).toBe('PO-0001'); expect(nextPoNumber(['PO-0004', 'PO-0002'])).toBe('PO-0005'); });
  it('status follows received quantities', () => { expect(poStatusFor([{ qty: 5, received: 0 }])).toBe('ordered'); expect(poStatusFor([{ qty: 5, received: 2 }, { qty: 1, received: 1 }])).toBe('part_received'); expect(poStatusFor([{ qty: 5, received: 5 }])).toBe('received'); expect(poStatusFor([{ qty: 5, received: 0 }], true)).toBe('cancelled'); });
  it('balance is what is left to pay', () => expect(poBalance(1000, [{ amount: 400 }, { amount: 100.5 }])).toBe(499.5));
  it('weighted average cost blends old and new stock', () => { expect(averageCost(40, 120, 60, 130)).toBe(126); expect(averageCost(0, 120, 10, 130)).toBe(130); expect(averageCost(-3, 120, 10, 130)).toBe(130); });
});
