import type { Announcement, Business, Customer, Doc, Expense, Job, PurchaseOrder, Supplier, IssueFlag, Order, PaymentEntry, Product, StaffMember, StockMove } from '@limepos/shared';
import type { Repo } from './types';
export class MemoryRepo implements Repo {
  private products = new Map<string, Product>();
  private orders = new Map<string, Order>();
  private payments: PaymentEntry[] = [];
  private issues: IssueFlag[] = [];
  private businesses = new Map<string, Business>();
  private customers = new Map<string, Customer>();
  private staff = new Map<string, StaffMember>();
  private moves: (StockMove & { biz: string })[] = [];
  private k = (b: string, id: string) => `${b}/${id}`;
  async listProducts(b: string) { return [...this.products].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getProduct(b: string, id: string) { const p = this.products.get(this.k(b, id)); return p && structuredClone(p); }
  async saveProduct(b: string, p: Product) { this.products.set(this.k(b, p.id), structuredClone(p)); }
  async saveProducts(b: string, ps: Product[]) { for (const p of ps) await this.saveProduct(b, p); }
  async getBusiness(b: string) { const x = this.businesses.get(b); return x && structuredClone(x); }
  async saveBusiness(x: Business) { this.businesses.set(x.id, structuredClone(x)); }
  private expenses = new Map<string, Expense>();
  async listExpenses(b: string) { return [...this.expenses].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getExpense(b: string, id: string) { const x = this.expenses.get(this.k(b, id)); return x && structuredClone(x); }
  async saveExpense(b: string, e: Expense) { this.expenses.set(this.k(b, e.id), structuredClone(e)); }
  private suppliers = new Map<string, Supplier>(); private pos = new Map<string, PurchaseOrder>();
  private announcements = new Map<string, Announcement>();
  async listAnnouncements() { return [...this.announcements.values()].map(x => structuredClone(x)); }
  async saveAnnouncement(a: Announcement) { this.announcements.set(a.id, structuredClone(a)); }
  async deleteAnnouncement(id: string) { this.announcements.delete(id); }
  async listSuppliers(b: string) { return [...this.suppliers].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getSupplier(b: string, id: string) { const x = this.suppliers.get(this.k(b, id)); return x && structuredClone(x); }
  async saveSupplier(b: string, s: Supplier) { this.suppliers.set(this.k(b, s.id), structuredClone(s)); }
  async listPurchaseOrders(b: string) { return [...this.pos].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getPurchaseOrder(b: string, id: string) { const x = this.pos.get(this.k(b, id)); return x && structuredClone(x); }
  async savePurchaseOrder(b: string, p: PurchaseOrder) { this.pos.set(this.k(b, p.id), structuredClone(p)); }
  private jobs = new Map<string, Job>();
  async listJobs(b: string) { return [...this.jobs].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getJob(b: string, id: string) { const x = this.jobs.get(this.k(b, id)); return x && structuredClone(x); }
  async saveJob(b: string, j: Job) { this.jobs.set(this.k(b, j.id), structuredClone(j)); }
  private docs = new Map<string, Doc>();
  async listDocuments(b: string) { return [...this.docs].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getDocument(b: string, id: string) { const x = this.docs.get(this.k(b, id)); return x && structuredClone(x); }
  async saveDocument(b: string, d: Doc) { this.docs.set(this.k(b, d.id), structuredClone(d)); }
  async listCustomers(b: string) { return [...this.customers].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getCustomer(b: string, id: string) { const x = this.customers.get(this.k(b, id)); return x && structuredClone(x); }
  async saveCustomer(b: string, c: Customer) { this.customers.set(this.k(b, c.id), structuredClone(c)); }
  async listStaff(b: string) { return [...this.staff].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getStaff(b: string, uid: string) { const x = this.staff.get(this.k(b, uid)); return x && structuredClone(x); }
  async saveStaff(b: string, m: StaffMember) { this.staff.set(this.k(b, m.uid), structuredClone(m)); }
  async appendStockMoves(b: string, ms: StockMove[]) { for (const m of ms) this.moves.push({ ...structuredClone(m), biz: b }); }
  async listStockMoves(b: string, productId?: string) { return this.moves.filter(m => m.biz === b && (!productId || m.productId === productId)).map(({ biz: _b, ...m }) => m); }
  async getOrder(b: string, id: string) { const o = this.orders.get(this.k(b, id)); return o && structuredClone(o); }
  async findOrderByClientRef(b: string, ref: string) { return (await this.listOrders(b)).find(o => o.clientRef === ref); }
  async listOrders(b: string) { return [...this.orders].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async saveOrder(b: string, o: Order) { this.orders.set(this.k(b, o.id), structuredClone(o)); }
  async appendPayment(b: string, p: PaymentEntry) { this.payments.push(Object.freeze({ ...p, orderId: p.orderId }) as PaymentEntry); void b; }
  async listPayments(_b: string, orderId?: string) { return this.payments.filter(p => !orderId || p.orderId === orderId); }
  async addIssue(_b: string, i: IssueFlag) { this.issues.push(i); }
  async listIssues(_b: string) { return [...this.issues]; }
}
