import { describe, it, expect } from 'vitest';
import { parseAmount, normalizePhone, quickCash, blockReason } from './checkout';
describe('parseAmount', () => {
  it('accepts normal and comma decimals', () => { expect(parseAmount('150')).toBe(150); expect(parseAmount('150,5')).toBe(150.5); expect(parseAmount(' 1 50 ')).toBe(150); });
  it('rejects junk', () => { for (const s of ['', 'abc', '12.345', '-5', '1.2.3']) expect(parseAmount(s)).toBeNull(); });
});
describe('normalizePhone', () => {
  it('normalises Ghana formats to +233', () => {
    for (const s of ['024 555 0142', '0245550142', '233245550142', '+233 24 555 0142', '245550142', '(024) 555-0142']) expect(normalizePhone(s)).toEqual({ ok: true, value: '+233245550142' });
  });
  it('treats empty as fine and flags bad numbers', () => { expect(normalizePhone('  ')).toEqual({ ok: true, value: undefined }); expect(normalizePhone('12345').ok).toBe(false); });
});
describe('quickCash', () => {
  it('suggests round-ups above the total', () => { expect(quickCash(106)).toEqual([110, 150, 200]); expect(quickCash(100)).toEqual([200]); expect(quickCash(0)).toEqual([]); });
});
describe('blockReason', () => {
  const base = { hasItems: true, mode: 'counter' as const, table: '', method: 'cash' as const, total: 106, received: 150, receivedText: '150', reference: '', phoneOk: true };
  it('is null when ready', () => expect(blockReason(base)).toBeNull());
  it('explains every block', () => {
    expect(blockReason({ ...base, hasItems: false })).toMatch(/Tap a product/);
    expect(blockReason({ ...base, receivedText: '', received: null })).toMatch(/Enter the cash/);
    expect(blockReason({ ...base, received: 100, receivedText: '100' })).toMatch(/short by GHS 6.00/);
    expect(blockReason({ ...base, method: 'momo' })).toMatch(/MoMo transaction ID/);
    expect(blockReason({ ...base, method: 'momo', reference: 'TX12345' })).toBeNull();
    expect(blockReason({ ...base, mode: 'table' })).toMatch(/Choose a table/);
    expect(blockReason({ ...base, phoneOk: false })).toMatch(/phone/);
  });
});
