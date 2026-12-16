import { fmtGHS, type PaymentMethod } from '@limepos/shared';

/** Parses what a cashier types: "150", "150.5", "150,50", " 1 50 ". Returns null if not a money amount. */
export function parseAmount(s: string): number | null {
  const t = s.trim().replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null;
}

export { normalizePhone, type PhoneResult } from '@limepos/shared';

/** Round-up cash suggestions above the total (exact is offered separately). Max 3. */
export function quickCash(total: number): number[] {
  if (total <= 0) return [];
  const up = [10, 50, 100, 200].map(n => Math.ceil(total / n) * n).filter(v => v > total);
  return [...new Set(up)].sort((a, b) => a - b).slice(0, 3);
}

export interface BlockInput { hasItems: boolean; mode: 'counter' | 'table'; table: string; method: PaymentMethod; total: number; received: number | null; receivedText: string; reference: string; phoneOk: boolean }
/** Why the main button is disabled, in words. null = ready. */
export function blockReason(i: BlockInput): string | null {
  if (!i.hasItems) return 'Tap a product to start an order.';
  if (!i.phoneOk) return 'Fix the customer phone number or clear it.';
  if (i.mode === 'table') return i.table ? null : 'Choose a table.';
  if (i.method === 'cash') {
    if (!i.receivedText.trim()) return `Enter the cash received (at least ${fmtGHS(i.total)}).`;
    if (i.received === null) return 'Cash received must be a number, like 150 or 150.50.';
    if (i.received < i.total) return `Cash received is short by ${fmtGHS(i.total - i.received)}.`;
    return null;
  }
  return i.reference.trim().length >= 4 ? null : `Enter the ${i.method === 'momo' ? 'MoMo transaction ID' : 'card approval code'} (at least 4 characters).`;
}
