/** Offline-first outbox. Writes get idempotency refs; failed/offline writes are queued and replayed in order.
 *  Refused writes are never dropped silently: they move to a visible "needs attention" list. */
export interface Job { id: string; method: 'POST'; path: string; body: unknown }
export interface Rejected { job: Job; status: number; body: unknown; at: string }
const KEY = 'limepos.outbox.v1', REJ = 'limepos.rejected.v1';
const rd = <T,>(k: string): T[] => { try { return JSON.parse(localStorage.getItem(k) ?? '[]'); } catch { return []; } };
const wr = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked: stays in memory only */ } };
export const newRef = () => crypto.randomUUID();
export const pending = () => rd<Job>(KEY).length;
export const enqueue = (j: Job) => wr(KEY, [...rd<Job>(KEY), j]);
export const rejectedList = () => rd<Rejected>(REJ);
export const dismissRejected = (jobId: string) => wr(REJ, rd<Rejected>(REJ).filter(r => r.job.id !== jobId));
const recordRejected = (job: Job, status: number, body: unknown) => wr(REJ, [...rd<Rejected>(REJ), { job, status, body, at: new Date().toISOString() }]);

export interface SendResult { ok: boolean; status: number; body?: unknown }
type Sender = (j: Job) => Promise<SendResult>;
/** 2xx = done. 400/403/404/409... = permanently refused: moved to the attention list. Network, 5xx, 408, 429 and 401 (expired sign-in) = keep and retry later. */
export async function flush(send: Sender, onRejected?: (j: Job, status: number) => void): Promise<number> {
  let q = rd<Job>(KEY);
  while (q.length) {
    let res; try { res = await send(q[0]); } catch { break; }
    if (res.ok) q = q.slice(1);
    else if (res.status >= 400 && res.status < 500 && ![401, 408, 429].includes(res.status)) { recordRejected(q[0], res.status, res.body); onRejected?.(q[0], res.status); q = q.slice(1); }
    else break;
    wr(KEY, q);
  }
  wr(KEY, q); return q.length;
}
