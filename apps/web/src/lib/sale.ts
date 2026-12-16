import { enqueue, newRef, pending, type SendResult } from './outbox';
import { describeError } from './errors';

export type SaleResult = { kind: 'done' } | { kind: 'queued' } | { kind: 'rejected'; step: 'order' | 'payment'; message: string };
type Send = (path: string, body: unknown) => Promise<SendResult>;
const retryable = (s: number) => s >= 500 || s === 408 || s === 429;
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Sends an order (and its payment) now when possible so the cashier gets the real answer.
 *  Offline or server trouble: both are queued and replayed safely. A refusal is returned, never swallowed. */
export async function submitSale(send: Send, order: { id: string; [k: string]: unknown }, payment: Record<string, unknown> | null, nameOf: (id: string) => string): Promise<SaleResult> {
  const payPath = `/orders/${order.id}/payments`;
  const queueBoth = (): SaleResult => { enqueue({ id: newRef(), method: 'POST', path: '/orders', body: order }); if (payment) enqueue({ id: newRef(), method: 'POST', path: payPath, body: payment }); return { kind: 'queued' }; };
  if (pending() > 0 || offline()) return queueBoth();            // keep ordering: earlier queued sales go first

  let r: SendResult; try { r = await send('/orders', order); } catch { return queueBoth(); }
  if (!r.ok) return retryable(r.status) ? queueBoth() : { kind: 'rejected', step: 'order', message: describeError(r.status, r.body, nameOf) };
  if (!payment) return { kind: 'done' };

  let p: SendResult; try { p = await send(payPath, payment); } catch { enqueue({ id: newRef(), method: 'POST', path: payPath, body: payment }); return { kind: 'queued' }; }
  if (p.ok) return { kind: 'done' };
  if (retryable(p.status)) { enqueue({ id: newRef(), method: 'POST', path: payPath, body: payment }); return { kind: 'queued' }; }
  return { kind: 'rejected', step: 'payment', message: describeError(p.status, p.body, nameOf) };
}
