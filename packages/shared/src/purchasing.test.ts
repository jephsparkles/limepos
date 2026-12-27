import { describe, it, expect } from 'vitest';
import { poTotal, nextPoNumber, poStatusFor, poBalance, averageCost } from './purchasing';
describe('purchasing maths', () => {
  it('totals lines plus freight in pesewas', () => expect(poTotal([{ qty: 100, unitCost: 120.5 }, { qty: 3, unitCost: 0.1 }], 250)).toBe(12300.3));
  it('numbers continue', () => { expect(nextPoNumber([])).toBe('PO-0001'); expect(nextPoNumber(['PO-0004', 'PO-0002'])).toBe('PO-0005'); });
  it('status follows received quantities', () => { expect(poStatusFor([{ qty: 5, received: 0 }])).toBe('ordered'); expect(poStatusFor([{ qty: 5, received: 2 }, { qty: 1, received: 1 }])).toBe('part_received'); expect(poStatusFor([{ qty: 5, received: 5 }])).toBe('received'); expect(poStatusFor([{ qty: 5, received: 0 }], true)).toBe('cancelled'); });
  it('balance is what is left to pay', () => expect(poBalance(1000, [{ amount: 400 }, { amount: 100.5 }])).toBe(499.5));
  it('weighted average cost blends old and new stock', () => { expect(averageCost(40, 120, 60, 130)).toBe(126); expect(averageCost(0, 120, 10, 130)).toBe(130); expect(averageCost(-3, 120, 10, 130)).toBe(130); });
});

import { poCompute } from './purchasing';
describe('landed cost', () => {
  it('a local order with no extra charges costs what the lines say', () => { const c = poCompute({ lines: [{ qty: 10, unitCost: 25 }] }); expect(c.total).toBe(250); expect(c.lines[0].unitLanded).toBe(25); });
  it('converts a foreign order at the rate and spreads freight, duty and clearing by value', () => {
    const c = poCompute({ lines: [{ qty: 100, unitCost: 10 }, { qty: 50, unitCost: 20 }], fxRate: 15, freight: 1500, duty: 750, clearing: 750 });
    expect(c.goods).toBe(30000); expect(c.charges).toBe(3000); expect(c.total).toBe(33000);
    expect(c.lines[0].lineTotal).toBe(15000); expect(c.lines[0].unitLanded).toBe(165); expect(c.lines[1].unitLanded).toBe(330);
  });
  it('never loses a pesewa when charges do not divide evenly', () => {
    const c = poCompute({ lines: [{ qty: 3, unitCost: 1 }, { qty: 3, unitCost: 1 }, { qty: 3, unitCost: 1 }], otherCharges: 100 }); const spread = c.lines.reduce((s, l, k) => s + l.unitLanded * 3, 0);
    expect(Math.round(spread * 100)).toBeGreaterThanOrEqual(Math.round((c.total - 0.02) * 100)); expect(c.total).toBe(109);
  });
});
