import type { Order, Product, Session } from '@limepos/shared';
import { flush, type Job, type SendResult } from './outbox';
import { submitSale } from './sale';
import { cachedName } from './catalogue';
/** Dev: '/api' (proxied by Vite). Production: set VITE_API_URL=https://api.yourdomain.com at build time. */
const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '/api').replace(/\/+$/, '');
/** Firebase hands out short-lived tokens, so each request asks for a fresh one (the SDK caches and refreshes it). */
let getToken: () => Promise<string> = async () => '';
export const setTokenProvider = (f: () => Promise<string>) => { getToken = f; };
export const setToken = (t: string) => setTokenProvider(async () => t);   // demo mode only
const call = async (method: string, path: string, body?: unknown) =>
  fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken()}` }, body: body === undefined ? undefined : JSON.stringify(body) });
const json = async <T,>(r: Response): Promise<T> => { if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status, body: await r.json().catch(() => ({})) }); return r.json(); };
const send = async (path: string, body: unknown): Promise<SendResult> => { const r = await call('POST', path, body); return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) }; };

export const api = {
  products: () => call('GET', '/products').then(r => json<Product[]>(r)),
  orders: () => call('GET', '/orders').then(r => json<Order[]>(r)),
  attendantReport: () => call('GET', '/reports/attendants').then(r => json<AttendantRow[]>(r)),
  delays: () => call('GET', '/reports/delays').then(r => json<Order[]>(r)),
  setStatus: (id: string, status: string) => call('POST', `/orders/${id}/status`, { status }).then(r => json<Order>(r)),
};
export interface AttendantRow { attendantId: string; name: string; orders: number; revenue: number; avgTicket: number; editsPerOrder: number; issueRate: number; avgCycleMinutes: number | null }

export const sendSale = (order: { id: string; [k: string]: unknown }, payment: Record<string, unknown> | null, nameOf: (id: string) => string = cachedName) => submitSale(send, order, payment, nameOf);
export const sync = () => flush((j: Job) => send(j.path, j.body));
export const mockSession = (s: Session) => `dev:${s.uid}:${s.name}:${s.role}:${s.businessId}`;
