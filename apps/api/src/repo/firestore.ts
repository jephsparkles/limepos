import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Announcement, Business, Customer, Doc, Expense, Job, PurchaseOrder, Supplier, IssueFlag, Order, PaymentEntry, Product, StaffMember, StockMove } from '@limepos/shared';
import type { Repo } from './types';
/** Multi-tenant layout: /businesses/{id}/{collection}/{docId}. Payments use create() so they can never be overwritten. */
export class FirestoreRepo implements Repo {
  private db: Firestore;
  constructor(db: Firestore = getFirestore()) {
    this.db = db;
    // Optional fields (table, note, reference...) are left undefined; without this Firestore throws on them and the sale fails half-way.
    try { db.settings({ ignoreUndefinedProperties: true }); } catch { /* already configured */ }
  }
  private col = (b: string, name: string) => this.db.collection('businesses').doc(b).collection(name);
  async listProducts(b: string) { return (await this.col(b, 'products').get()).docs.map(d => d.data() as Product); }
  async getProduct(b: string, id: string) { const d = await this.col(b, 'products').doc(id).get(); return d.exists ? (d.data() as Product) : undefined; }
  async saveProduct(b: string, p: Product) { await this.col(b, 'products').doc(p.id).set(p); }
  async saveProducts(b: string, ps: Product[]) {
    for (let i = 0; i < ps.length; i += 400) { const batch = this.db.batch(); for (const p of ps.slice(i, i + 400)) batch.set(this.col(b, 'products').doc(p.id), p); await batch.commit(); }
  }
  async getBusiness(b: string) { const d = await this.db.collection('businesses').doc(b).get(); return d.exists ? (d.data() as Business) : undefined; }
  async saveBusiness(x: Business) { await this.db.collection('businesses').doc(x.id).set(x); }
  async listExpenses(b: string) { return (await this.col(b, 'expenses').get()).docs.map(d => d.data() as Expense); }
  async getExpense(b: string, id: string) { const d = await this.col(b, 'expenses').doc(id).get(); return d.exists ? (d.data() as Expense) : undefined; }
  async saveExpense(b: string, e: Expense) { await this.col(b, 'expenses').doc(e.id).set(e); }
  async listAnnouncements() { return (await this.db.collection('announcements').get()).docs.map(d => d.data() as Announcement); }
  async saveAnnouncement(a: Announcement) { await this.db.collection('announcements').doc(a.id).set(a); }
  async deleteAnnouncement(id: string) { await this.db.collection('announcements').doc(id).delete(); }
  async listSuppliers(b: string) { return (await this.col(b, 'suppliers').get()).docs.map(d => d.data() as Supplier); }
  async getSupplier(b: string, id: string) { const d = await this.col(b, 'suppliers').doc(id).get(); return d.exists ? (d.data() as Supplier) : undefined; }
  async saveSupplier(b: string, s: Supplier) { await this.col(b, 'suppliers').doc(s.id).set(s); }
  async listPurchaseOrders(b: string) { return (await this.col(b, 'purchaseOrders').get()).docs.map(d => d.data() as PurchaseOrder); }
  async getPurchaseOrder(b: string, id: string) { const d = await this.col(b, 'purchaseOrders').doc(id).get(); return d.exists ? (d.data() as PurchaseOrder) : undefined; }
  async savePurchaseOrder(b: string, p: PurchaseOrder) { await this.col(b, 'purchaseOrders').doc(p.id).set(p); }
  async listJobs(b: string) { return (await this.col(b, 'jobs').get()).docs.map(d => d.data() as Job); }
  async getJob(b: string, id: string) { const d = await this.col(b, 'jobs').doc(id).get(); return d.exists ? (d.data() as Job) : undefined; }
  async saveJob(b: string, j: Job) { await this.col(b, 'jobs').doc(j.id).set(j); }
  async listDocuments(b: string) { return (await this.col(b, 'documents').get()).docs.map(d => d.data() as Doc); }
  async getDocument(b: string, id: string) { const d = await this.col(b, 'documents').doc(id).get(); return d.exists ? (d.data() as Doc) : undefined; }
  async saveDocument(b: string, d: Doc) { await this.col(b, 'documents').doc(d.id).set(d); }
  async listCustomers(b: string) { return (await this.col(b, 'customers').get()).docs.map(d => d.data() as Customer); }
  async getCustomer(b: string, id: string) { const d = await this.col(b, 'customers').doc(id).get(); return d.exists ? (d.data() as Customer) : undefined; }
  async saveCustomer(b: string, c: Customer) { await this.col(b, 'customers').doc(c.id).set(c); }
  async listStaff(b: string) { return (await this.col(b, 'staff').get()).docs.map(d => d.data() as StaffMember); }
  async getStaff(b: string, uid: string) { const d = await this.col(b, 'staff').doc(uid).get(); return d.exists ? (d.data() as StaffMember) : undefined; }
  async saveStaff(b: string, m: StaffMember) { await this.col(b, 'staff').doc(m.uid).set(m); }
  async appendStockMoves(b: string, ms: StockMove[]) { for (let i = 0; i < ms.length; i += 400) { const batch = this.db.batch(); for (const m of ms.slice(i, i + 400)) batch.create(this.col(b, 'stock_moves').doc(m.id), m); await batch.commit(); } }
  async listStockMoves(b: string, productId?: string) { const q = productId ? this.col(b, 'stock_moves').where('productId', '==', productId) : this.col(b, 'stock_moves'); return (await q.get()).docs.map(d => d.data() as StockMove); }
  async getOrder(b: string, id: string) { const d = await this.col(b, 'orders').doc(id).get(); return d.exists ? (d.data() as Order) : undefined; }
  async findOrderByClientRef(b: string, ref: string) { const s = await this.col(b, 'orders').where('clientRef', '==', ref).limit(1).get(); return s.empty ? undefined : (s.docs[0].data() as Order); }
  async listOrders(b: string) { return (await this.col(b, 'orders').orderBy('createdAt', 'desc').limit(500).get()).docs.map(d => d.data() as Order); }
  async saveOrder(b: string, o: Order) { await this.col(b, 'orders').doc(o.id).set(o); }
  async appendPayment(b: string, p: PaymentEntry) { await this.col(b, 'payments').doc(p.id).create(p); }
  async listPayments(b: string, orderId?: string) { const q = orderId ? this.col(b, 'payments').where('orderId', '==', orderId) : this.col(b, 'payments'); return (await q.get()).docs.map(d => d.data() as PaymentEntry); }
  async addIssue(b: string, i: IssueFlag) { await this.col(b, 'issues').doc(i.id).create(i); }
  async listIssues(b: string) { return (await this.col(b, 'issues').get()).docs.map(d => d.data() as IssueFlag); }
}
