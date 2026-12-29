export type Role = 'owner' | 'manager' | 'attendant' | 'kitchen';
export const PAYMENT_METHODS = ['cash', 'momo', 'card', 'bank', 'cheque'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/** Label shown to people, and what to ask for as the proof of payment. */
export const METHOD_INFO: Record<PaymentMethod, { label: string; short: string; ref: string }> = {
  cash: { label: 'Cash', short: 'Cash', ref: '' },
  momo: { label: 'Mobile money', short: 'MoMo', ref: 'MoMo transaction ID' },
  card: { label: 'Card', short: 'Card', ref: 'Card approval code' },
  bank: { label: 'Bank transfer', short: 'Bank transfer', ref: 'Bank transfer reference' },
  cheque: { label: 'Cheque', short: 'Cheque', ref: 'Cheque number' },
};
export type OrderStatus = 'new' | 'in_progress' | 'ready' | 'served' | 'paid' | 'void';
export type OrderKind = 'counter' | 'table';

export type BusinessType = 'restaurant' | 'shop' | 'showroom';
export type Unit = 'each' | 'box' | 'piece' | 'set' | 'pair';
export type CustomerKind = 'individual' | 'contractor' | 'architect' | 'company';

/** Each size/finish combination is its own product (own SKU, own stock). `group` ties the family together. */
export interface Product {
  id: string; name: string; category: string;
  sku?: string; group?: string; size?: string; finish?: string;
  unit?: Unit;              // default 'each'
  m2PerBox?: number;        // tiles: coverage of one box, so m2 can be converted to boxes
  price: number;            // selling price per unit, GHS
  costPrice: number;        // for margin reports
  trackStock: boolean;
  stock: number;            // sellable stock at the showroom / counter. Sales deduct from here
  warehouseStock?: number;  // second location; moved to the showroom with a transfer
  lowStockAt: number; available: boolean;
  image?: string;           // small picture (data URL), shown on quotes and invoices
  sourcing?: 'local' | 'foreign';   // where it was last bought from
}
/** A notice from Lime POS to every business: maintenance, a new feature, or an offer. Shown in the sidebar and controlled only by the platform owner. */
export type AnnouncementKind = 'maintenance' | 'feature' | 'offer' | 'notice';
export interface Announcement { id: string; kind: AnnouncementKind; title: string; body?: string; linkUrl?: string; linkLabel?: string; startsAt?: string; endsAt?: string; active: boolean; createdAt: string; updatedAt: string }
export interface TaxRate { name: string; rate: number }   // rate in percent, e.g. 15
export interface Business { id: string; terms?: string; name: string; type: BusinessType; phone?: string; address?: string; email?: string; tin?: string; paymentInfo?: string; taxes?: TaxRate[]; logo?: string; brandColor?: string; createdAt: string; ownerUid?: string }
export interface Customer { id: string; name: string; kind: CustomerKind; phone?: string; email?: string; address?: string; notes?: string; createdAt: string; createdBy: string }
export interface StaffMember { uid: string; name: string; email: string; role: Role; disabled: boolean; grants?: Grant[]; createdAt: string }
/** Append-only record of stock changes that are not sales. */
export interface StockMove { id: string; productId: string; kind: 'transfer' | 'import' | 'adjust' | 'receive'; location?: 'showroom' | 'warehouse'; qty: number; note?: string; by: string; at: string }
export interface OrderItem { productId: string; name: string; qty: number; unitPrice: number; note?: string }
export interface Order {
  id: string; businessId: string; kind: OrderKind; table?: string; customerPhone?: string;
  items: OrderItem[]; total: number; status: OrderStatus;
  customerId?: string; customerName?: string;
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
/** Extra things management can switch on for a staff member. 'invoicing' lets an attendant create quotes and invoices and take payments on them. */
export type Grant = 'invoicing';
export interface Session { uid: string; businessId: string; name: string; role: Role; grants?: Grant[]; platform?: boolean }
