export type Role = 'owner' | 'manager' | 'attendant' | 'kitchen';
export type PaymentMethod = 'cash' | 'momo' | 'card';
export type OrderStatus = 'new' | 'in_progress' | 'ready' | 'served' | 'paid' | 'void';
export type OrderKind = 'counter' | 'table';

export interface Product {
  id: string; name: string; category: string;
  price: number;            // selling price, GHS (minor-unit safe via pesewas helpers)
  costPrice: number;        // foundation for Phase 2 margin reports
  trackStock: boolean; stock: number; lowStockAt: number; available: boolean;
}
export interface OrderItem { productId: string; name: string; qty: number; unitPrice: number; note?: string }
export interface Order {
  id: string; businessId: string; kind: OrderKind; table?: string; customerPhone?: string;
  items: OrderItem[]; total: number; status: OrderStatus;
  attendantId: string; attendantName: string;   // who took the order
  createdAt: string; sentAt?: string; readyAt?: string; servedAt?: string; paidAt?: string;
  modifications: number;                          // edits after creation, for performance tracking
  clientRef: string;                              // idempotency key from device
}
/** Append-only. Corrections are new entries with kind 'refund' or 'void'. Never edited. */
export interface PaymentEntry {
  id: string; orderId: string; kind: 'payment' | 'refund'; method: PaymentMethod;
  amount: number; reference?: string; recordedBy: string; at: string; clientRef: string;
}
export interface IssueFlag { id: string; orderId: string; type: 'delay' | 'complaint' | 'void'; note: string; attendantId: string; at: string }
export interface Session { uid: string; businessId: string; name: string; role: Role }
