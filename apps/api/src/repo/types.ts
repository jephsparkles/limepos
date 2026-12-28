import type { Announcement, Business, Customer, Doc, Expense, Job, PurchaseOrder, Supplier, IssueFlag, Order, PaymentEntry, Product, StaffMember, StockMove } from '@limepos/shared';
/** Storage boundary. Memory impl for dev/tests; Firestore impl for production. */
export interface Repo {
  listProducts(biz: string): Promise<Product[]>;
  getProduct(biz: string, id: string): Promise<Product | undefined>;
  saveProduct(biz: string, p: Product): Promise<void>;
  saveProducts(biz: string, ps: Product[]): Promise<void>;                 // batched (Firestore max 500 per batch)
  getBusiness(biz: string): Promise<Business | undefined>;
  saveBusiness(b: Business): Promise<void>;
  listExpenses(biz: string): Promise<Expense[]>;
  getExpense(biz: string, id: string): Promise<Expense | undefined>;
  saveExpense(biz: string, e: Expense): Promise<void>;
  listAnnouncements(): Promise<Announcement[]>;
  saveAnnouncement(a: Announcement): Promise<void>;
  deleteAnnouncement(id: string): Promise<void>;
  listSuppliers(biz: string): Promise<Supplier[]>;
  getSupplier(biz: string, id: string): Promise<Supplier | undefined>;
  saveSupplier(biz: string, s: Supplier): Promise<void>;
  listPurchaseOrders(biz: string): Promise<PurchaseOrder[]>;
  getPurchaseOrder(biz: string, id: string): Promise<PurchaseOrder | undefined>;
  savePurchaseOrder(biz: string, p: PurchaseOrder): Promise<void>;
  listJobs(biz: string): Promise<Job[]>;
  getJob(biz: string, id: string): Promise<Job | undefined>;
  saveJob(biz: string, j: Job): Promise<void>;
  listDocuments(biz: string): Promise<Doc[]>;
  getDocument(biz: string, id: string): Promise<Doc | undefined>;
  saveDocument(biz: string, d: Doc): Promise<void>;
  listCustomers(biz: string): Promise<Customer[]>;
  getCustomer(biz: string, id: string): Promise<Customer | undefined>;
  saveCustomer(biz: string, c: Customer): Promise<void>;
  listStaff(biz: string): Promise<StaffMember[]>;
  getStaff(biz: string, uid: string): Promise<StaffMember | undefined>;
  saveStaff(biz: string, m: StaffMember): Promise<void>;
  appendStockMoves(biz: string, moves: StockMove[]): Promise<void>;          // append only
  listStockMoves(biz: string, productId?: string): Promise<StockMove[]>;
  getOrder(biz: string, id: string): Promise<Order | undefined>;
  findOrderByClientRef(biz: string, ref: string): Promise<Order | undefined>;
  listOrders(biz: string): Promise<Order[]>;
  saveOrder(biz: string, o: Order): Promise<void>;
  appendPayment(biz: string, p: PaymentEntry): Promise<void>;   // append only, no update/delete exists
  listPayments(biz: string, orderId?: string): Promise<PaymentEntry[]>;
  addIssue(biz: string, i: IssueFlag): Promise<void>;
  listIssues(biz: string): Promise<IssueFlag[]>;
}
