import type { Order, PaymentEntry, Product, IssueFlag } from '@limepos/shared';
import type { Repo } from './types';
export class MemoryRepo implements Repo {
  private products = new Map<string, Product>();
  private orders = new Map<string, Order>();
  private payments: PaymentEntry[] = [];
  private issues: IssueFlag[] = [];
  private k = (b: string, id: string) => `${b}/${id}`;
  async listProducts(b: string) { return [...this.products].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async getProduct(b: string, id: string) { const p = this.products.get(this.k(b, id)); return p && structuredClone(p); }
  async saveProduct(b: string, p: Product) { this.products.set(this.k(b, p.id), structuredClone(p)); }
  async getOrder(b: string, id: string) { const o = this.orders.get(this.k(b, id)); return o && structuredClone(o); }
  async findOrderByClientRef(b: string, ref: string) { return (await this.listOrders(b)).find(o => o.clientRef === ref); }
  async listOrders(b: string) { return [...this.orders].filter(([k]) => k.startsWith(b + '/')).map(([, v]) => structuredClone(v)); }
  async saveOrder(b: string, o: Order) { this.orders.set(this.k(b, o.id), structuredClone(o)); }
  async appendPayment(b: string, p: PaymentEntry) { this.payments.push(Object.freeze({ ...p, orderId: p.orderId }) as PaymentEntry); void b; }
  async listPayments(_b: string, orderId?: string) { return this.payments.filter(p => !orderId || p.orderId === orderId); }
  async addIssue(_b: string, i: IssueFlag) { this.issues.push(i); }
  async listIssues(_b: string) { return [...this.issues]; }
}
