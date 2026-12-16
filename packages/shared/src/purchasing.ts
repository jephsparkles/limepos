import { fromPesewas, toPesewas } from './money';
import type { PaymentMethod } from './types';

export interface Supplier { id: string; name: string; contact?: string; phone?: string; email?: string; address?: string; notes?: string; createdAt: string; createdBy: string }
export type POStatus = 'ordered' | 'part_received' | 'received' | 'cancelled';
export interface POLine { productId?: string; description: string; qty: number; unitCost: number; received: number; lineTotal: number }
export interface POReceipt { id: string; at: string; by: string; byName: string; location: 'warehouse' | 'showroom'; note?: string; lines: { index: number; qty: number }[] }
export interface POPayment { id: string; amount: number; method: PaymentMethod; reference?: string; at: string; by: string; byName: string }
export interface PurchaseOrder {
  id: string; number: string; status: POStatus; supplierId: string; supplierName: string;
  lines: POLine[]; otherCharges: number; total: number; paid: number; balance: number;
  expectedDate?: string; notes?: string; receipts: POReceipt[]; payments: POPayment[];
  createdAt: string; createdBy: string; createdByName: string;
}

export function poTotal(lines: { qty: number; unitCost: number }[], otherCharges = 0): number {
  return fromPesewas(lines.reduce((s, l) => s + Math.round(l.qty * toPesewas(l.unitCost)), 0) + toPesewas(otherCharges));
}
export const poLineTotal = (qty: number, unitCost: number) => fromPesewas(Math.round(qty * toPesewas(unitCost)));
export const nextPoNumber = (existing: string[]) => `PO-${String(existing.reduce((m, x) => Math.max(m, Number(x.replace('PO-', '')) || 0), 0) + 1).padStart(4, '0')}`;
export const poStatusFor = (lines: { qty: number; received: number }[], cancelled = false): POStatus =>
  cancelled ? 'cancelled' : lines.every(l => l.received >= l.qty) ? 'received' : lines.some(l => l.received > 0) ? 'part_received' : 'ordered';
export const poBalance = (total: number, payments: { amount: number }[]) => fromPesewas(Math.max(0, toPesewas(total) - payments.reduce((s, p) => s + toPesewas(p.amount), 0)));
/** Weighted-average unit cost after receiving new stock. Keeps the margin figures honest when supplier prices change. */
export function averageCost(onHand: number, oldCost: number, receivedQty: number, newCost: number): number {
  const total = Math.max(0, onHand) + receivedQty; if (total <= 0) return newCost;
  return Math.round((Math.max(0, onHand) * oldCost + receivedQty * newCost) / total * 100) / 100;
}
