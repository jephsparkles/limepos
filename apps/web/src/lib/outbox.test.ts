import { describe, it, expect, beforeEach } from 'vitest';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { enqueue, flush, pending, rejectedList, dismissRejected } = await import('./outbox');
const job = (id: string) => ({ id, method: 'POST' as const, path: '/orders', body: {} });
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });
describe('outbox', () => {
  it('keeps jobs while offline and replays in order when back', async () => {
    enqueue(job('a')); enqueue(job('b'));
    expect(await flush(async () => { throw new Error('offline'); })).toBe(2);
    const sent: string[] = []; expect(await flush(async j => { sent.push(j.id); return { ok: true, status: 201 }; })).toBe(0);
    expect(sent).toEqual(['a', 'b']); expect(pending()).toBe(0);
  });
  it('moves refused jobs (409) to a visible attention list instead of losing them; retries 5xx', async () => {
    enqueue(job('a')); enqueue(job('b'));
    expect(await flush(async j => j.id === 'a' ? { ok: false, status: 409, body: { error: 'insufficient_stock' } } : { ok: false, status: 503 })).toBe(1);
    expect(rejectedList().map(r => r.job.id)).toEqual(['a']); expect(pending()).toBe(1);
    dismissRejected('a'); expect(rejectedList()).toHaveLength(0);
  });
  it('keeps jobs when the sign-in expired (401) so nothing is lost', async () => {
    enqueue(job('a')); expect(await flush(async () => ({ ok: false, status: 401 }))).toBe(1); expect(rejectedList()).toHaveLength(0);
  });
});
