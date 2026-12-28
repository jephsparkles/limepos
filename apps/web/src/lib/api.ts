import type { Announcement, Overview, StockReport, Grant, Expense, Financials, PurchaseOrder, Supplier, Job as DeliveryJob, JobStatus, JobType, Doc, DocKind, Business, Customer, Module, Order, Product, Session, StaffMember, StockMove, ImportPlan } from '@limepos/shared';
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

const req = async <T,>(method: string, path: string, body?: unknown) => json<T>(await call(method, path, body));
export interface BizInfo { business: Business; modules: Module[]; grants?: Grant[] }
export type AnnouncementInput = Pick<Announcement, 'kind' | 'title' | 'active'> & Partial<Pick<Announcement, 'body' | 'linkUrl' | 'linkLabel' | 'startsAt' | 'endsAt'>>;
export type ProductInput = Partial<Omit<Product, 'id'>> & { reason?: string };
export type ImportSummary = Pick<ImportPlan, 'errors' | 'warnings'> & { creates: number; updates: number };

export const api = {
  business: () => req<BizInfo>('GET', '/business'),
  saveBusiness: (b: Partial<Business> & { name: string; type: string }) => req<BizInfo>('PUT', '/business', b),
  docs: (q = '') => req<(Omit<Doc, 'payments'> & { paymentCount: number })[]>('GET', `/documents${q}`),
  doc: (id: string) => req<Doc>('GET', `/documents/${id}`),
  createDoc: (b: { kind: DocKind; customerId: string; lines: { productId?: string; description?: string; qty: number; unitPrice?: number }[]; notes?: string; dueAt?: string; validUntil?: string; deliveryAddress?: string; currency?: string; fxRate?: number }) => req<Doc>('POST', '/documents', b),
  convertDoc: (id: string) => req<Doc>('POST', `/documents/${id}/convert`),
  payDoc: (id: string, b: { amount: number; method: string; reference?: string; clientRef: string }) => req<Doc>('POST', `/documents/${id}/payments`, b),
  jobs: (q = '') => req<DeliveryJob[]>('GET', `/jobs${q}`),
  createJob: (b: { type: JobType; customerId: string; invoiceId?: string; siteAddress?: string; scheduledFor: string; timeSlot?: string; assigneeUid?: string; notes?: string }) => req<DeliveryJob>('POST', '/jobs', b),
  editJob: (id: string, b: { siteAddress?: string; scheduledFor?: string; timeSlot?: string; assigneeUid?: string | null; notes?: string }) => req<DeliveryJob>('PATCH', `/jobs/${id}`, b),
  jobStatus: (id: string, b: { status: JobStatus; note?: string; receivedBy?: string }) => req<DeliveryJob>('POST', `/jobs/${id}/status`, b),
  announcements: () => req<Announcement[]>('GET', '/announcements'),
  platformMe: () => req<{ admin: boolean }>('GET', '/platform/me'),
  platformAnnouncements: () => req<Announcement[]>('GET', '/platform/announcements'),
  saveAnnouncement: (b: AnnouncementInput, id?: string) => id ? req<Announcement>('PUT', `/platform/announcements/${id}`, b) : req<Announcement>('POST', '/platform/announcements', b),
  deleteAnnouncement: (id: string) => req<{ ok: boolean }>('DELETE', `/platform/announcements/${id}`),
  suppliers: () => req<Supplier[]>('GET', '/suppliers'),
  addSupplier: (b: Partial<Supplier>) => req<Supplier>('POST', '/suppliers', b),
  editSupplier: (id: string, b: Partial<Supplier>) => req<Supplier>('PATCH', `/suppliers/${id}`, b),
  pos: () => req<PurchaseOrder[]>('GET', '/purchase-orders'),
  createPo: (b: { supplierId: string; sourcing?: 'local' | 'foreign'; currency?: string; fxRate?: number; freight?: number; duty?: number; clearing?: number; shipRef?: string; lines: { productId?: string; description?: string; qty: number; unitCost: number }[]; otherCharges?: number; expectedDate?: string; notes?: string }) => req<PurchaseOrder>('POST', '/purchase-orders', b),
  receivePo: (id: string, b: { clientRef: string; lines: { index: number; qty: number }[]; location?: 'warehouse' | 'showroom'; note?: string }) => req<PurchaseOrder>('POST', `/purchase-orders/${id}/receive`, b),
  payPo: (id: string, b: { clientRef: string; amount: number; method: string; reference?: string }) => req<PurchaseOrder>('POST', `/purchase-orders/${id}/payments`, b),
  cancelPo: (id: string) => req<PurchaseOrder>('POST', `/purchase-orders/${id}/cancel`),
  overview: () => req<Overview>('GET', '/reports/overview'),
  financial: (from: string, to: string) => req<Financials>('GET', `/reports/financial?from=${from}&to=${to}`),
  expenses: (from: string, to: string) => req<Expense[]>('GET', `/expenses?from=${from}&to=${to}`),
  addExpense: (b: { date: string; category: string; description: string; amount: number; method: string; reference?: string }) => req<Expense>('POST', '/expenses', b),
  voidExpense: (id: string, reason: string) => req<Expense>('POST', `/expenses/${id}/void`, { reason }),
  creditDoc: (id: string, b: { lines: { index: number; qty: number }[]; restock: boolean; reason?: string }) => req<Doc>('POST', `/documents/${id}/credits`, b),
  refundDoc: (id: string, b: { amount: number; method: string; reference?: string; clientRef: string }) => req<Doc>('POST', `/documents/${id}/refunds`, b),
  voidDoc: (id: string) => req<Doc>('POST', `/documents/${id}/void`),
  putBusiness: (b: { name: string; type: string; phone?: string; address?: string }) => req<BizInfo>('PUT', '/business', b),
  signup: (b: { businessName: string; type: string }) => req<{ businessId: string }>('POST', '/signup', b),
  addProduct: (p: ProductInput) => req<Product>('POST', '/products', p),
  editProduct: (id: string, p: ProductInput) => req<Product>('PATCH', `/products/${id}`, p),
  transfer: (id: string, qty: number, from: 'warehouse' | 'showroom') => req<Product>('POST', `/products/${id}/transfer`, { qty, from }),
  moves: (id: string) => req<StockMove[]>('GET', `/products/${id}/moves`),
  importProducts: (rows: Record<string, string>[], rowNumbers: number[], dryRun = false) => req<ImportSummary & { created?: number; updated?: number }>('POST', '/products/import', { rows, rowNumbers, dryRun }),
  customers: (q = '') => req<Customer[]>('GET', `/customers?q=${encodeURIComponent(q)}`),
  customer: (id: string) => req<{ customer: Customer; orders: Order[]; totals: { orders: number; spent: number } }>('GET', `/customers/${id}`),
  addCustomer: (c: Partial<Customer>) => req<Customer>('POST', '/customers', c),
  editCustomer: (id: string, c: Partial<Customer>) => req<Customer>('PATCH', `/customers/${id}`, c),
  setGrants: (uid: string, grants: Grant[]) => req<StaffMember>('PUT', `/staff/${uid}/grants`, { grants }),
  stockReport: () => req<StockReport>('GET', '/reports/stock'),
  staff: () => req<StaffMember[]>('GET', '/staff'),
  addStaff: (s: { name: string; email: string; role: string }) => req<{ staff: StaffMember; resetLink: string }>('POST', '/staff', s),
  editStaff: (uid: string, s: { name?: string; role?: string; disabled?: boolean }) => req<StaffMember>('PATCH', `/staff/${uid}`, s),
  resetLink: (uid: string) => req<{ resetLink: string }>('POST', `/staff/${uid}/reset-link`),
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
