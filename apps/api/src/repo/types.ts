import type { Order, PaymentEntry, Product, IssueFlag } from '@limepos/shared';
/** Storage boundary. Memory impl for dev/tests; Firestore impl for production. */
export interface Repo {
  listProducts(biz: string): Promise<Product[]>;
  getProduct(biz: string, id: string): Promise<Product | undefined>;
  saveProduct(biz: string, p: Product): Promise<void>;
  getOrder(biz: string, id: string): Promise<Order | undefined>;
  findOrderByClientRef(biz: string, ref: string): Promise<Order | undefined>;
  listOrders(biz: string): Promise<Order[]>;
  saveOrder(biz: string, o: Order): Promise<void>;
  appendPayment(biz: string, p: PaymentEntry): Promise<void>;   // append only, no update/delete exists
  listPayments(biz: string, orderId?: string): Promise<PaymentEntry[]>;
  addIssue(biz: string, i: IssueFlag): Promise<void>;
  listIssues(biz: string): Promise<IssueFlag[]>;
}
