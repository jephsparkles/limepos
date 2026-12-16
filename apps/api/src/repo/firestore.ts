import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Order, PaymentEntry, Product, IssueFlag } from '@limepos/shared';
import type { Repo } from './types';
/** Multi-tenant layout: /businesses/{id}/{collection}/{docId}. Payments use create() so they can never be overwritten. */
export class FirestoreRepo implements Repo {
  private db: Firestore;
  constructor(db: Firestore = getFirestore()) { this.db = db; }
  private col = (b: string, name: string) => this.db.collection('businesses').doc(b).collection(name);
  async listProducts(b: string) { return (await this.col(b, 'products').get()).docs.map(d => d.data() as Product); }
  async getProduct(b: string, id: string) { const d = await this.col(b, 'products').doc(id).get(); return d.exists ? (d.data() as Product) : undefined; }
  async saveProduct(b: string, p: Product) { await this.col(b, 'products').doc(p.id).set(p); }
  async getOrder(b: string, id: string) { const d = await this.col(b, 'orders').doc(id).get(); return d.exists ? (d.data() as Order) : undefined; }
  async findOrderByClientRef(b: string, ref: string) { const s = await this.col(b, 'orders').where('clientRef', '==', ref).limit(1).get(); return s.empty ? undefined : (s.docs[0].data() as Order); }
  async listOrders(b: string) { return (await this.col(b, 'orders').orderBy('createdAt', 'desc').limit(500).get()).docs.map(d => d.data() as Order); }
  async saveOrder(b: string, o: Order) { await this.col(b, 'orders').doc(o.id).set(o); }
  async appendPayment(b: string, p: PaymentEntry) { await this.col(b, 'payments').doc(p.id).create(p); }
  async listPayments(b: string, orderId?: string) { const q = orderId ? this.col(b, 'payments').where('orderId', '==', orderId) : this.col(b, 'payments'); return (await q.get()).docs.map(d => d.data() as PaymentEntry); }
  async addIssue(b: string, i: IssueFlag) { await this.col(b, 'issues').doc(i.id).create(i); }
  async listIssues(b: string) { return (await this.col(b, 'issues').get()).docs.map(d => d.data() as IssueFlag); }
}
