import { describe, it, expect, beforeEach } from 'vitest';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { submitSale } = await import('./sale');
const { pending } = await import('./outbox');
const order = { id: 'o1', clientRef: 'ref-00000001', items: [] }; const pay = { clientRef: 'pay-00000001', method: 'cash', amount: 50 };
const nm = (id: string) => id === 'p1' ? 'Club Beer' : 'an item';
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });
describe('submitSale', () => {
  it('done when server accepts order and payment', async () => {
    const calls: string[] = []; const r = await submitSale(async p => { calls.push(p); return { ok: true, status: 201 }; }, order, pay, nm);
    expect(r.kind).toBe('done'); expect(calls).toEqual(['/orders', '/orders/o1/payments']); expect(pending()).toBe(0);
  });
  it('REFUSED order is returned with a clear reason and is NOT reported as success or queued', async () => {
    const r = await submitSale(async () => ({ ok: false, status: 409, body: { error: 'insufficient_stock', productId: 'p1', stock: 2 } }), order, pay, nm);
    expect(r).toEqual({ kind: 'rejected', step: 'order', message: 'Not enough stock for Club Beer (only 2 left). Reduce the quantity.' }); expect(pending()).toBe(0);
  });
  it('network failure queues both order and payment', async () => {
    const r = await submitSale(async () => { throw new Error('offline'); }, order, pay, nm); expect(r.kind).toBe('queued'); expect(pending()).toBe(2);
  });
  it('server 503 queues; a 400 on payment is reported', async () => {
    expect((await submitSale(async () => ({ ok: false, status: 503 }), order, null, nm)).kind).toBe('queued');
    for (const k of Object.keys(store)) delete store[k];
    let n = 0; const r = await submitSale(async () => (n++ === 0 ? { ok: true, status: 201 } : { ok: false, status: 400, body: {} }), order, pay, nm);
    expect(r).toMatchObject({ kind: 'rejected', step: 'payment' });
  });
  it('queues behind earlier unsent sales to keep order', async () => {
    await submitSale(async () => { throw new Error('offline'); }, order, null, nm);
    let sent = 0; const r = await submitSale(async () => { sent++; return { ok: true, status: 201 }; }, { ...order, id: 'o2' }, null, nm);
    expect(r.kind).toBe('queued'); expect(sent).toBe(0); expect(pending()).toBe(2);
  });
});
