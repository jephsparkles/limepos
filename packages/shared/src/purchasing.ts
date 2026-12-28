import { fromPesewas, toPesewas } from './money';
import type { PaymentMethod } from './types';

export interface Supplier { id: string; sourcing?: 'local' | 'foreign'; name: string; contact?: string; phone?: string; email?: string; address?: string; notes?: string; createdAt: string; createdBy: string }
export type POStatus = 'ordered' | 'part_received' | 'received' | 'cancelled';
export interface POLine {
  productId?: string; description: string; qty: number;
  unitCost: number;       // in the order's currency (GHS for local orders)
  received: number;
  lineTotal: number;      // goods value in GHS
  unitLanded?: number;    // GHS per unit including freight, duty and other charges. This is what stock costs you.
}
export type Sourcing = 'local' | 'foreign';
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CNY', 'AED', 'ZAR', 'INR', 'TRY'] as const;
/** Extra details for goods bought abroad. Charges are in GHS; unit costs on the lines are in `currency`. */
export interface ForeignTerms { currency: string; fxRate: number; freight: number; duty: number; clearing: number; shipRef?: string }
export interface POReceipt { id: string; at: string; by: string; byName: string; location: 'warehouse' | 'showroom'; note?: string; lines: { index: number; qty: number }[] }
export interface POPayment { id: string; amount: number; method: PaymentMethod; reference?: string; at: string; by: string; byName: string }
export interface PurchaseOrder {
  id: string; number: string; status: POStatus; supplierId: string; supplierName: string;
  sourcing?: Sourcing; foreign?: ForeignTerms;      // missing = a local order made before sourcing existed
  lines: POLine[]; otherCharges: number; total: number; paid: number; balance: number;
  expectedDate?: string; notes?: string; receipts: POReceipt[]; payments: POPayment[];
  createdAt: string; createdBy: string; createdByName: string;
}

export interface PoInput { lines: { qty: number; unitCost: number }[]; fxRate?: number; otherCharges?: number; freight?: number; duty?: number; clearing?: number }
export interface PoComputed { lines: { lineTotal: number; unitLanded: number }[]; goods: number; charges: number; total: number }
/** Totals in GHS. Foreign unit costs are converted at `fxRate`; every charge is then spread over the lines in proportion to their value, which gives each item's landed cost. */
export function poCompute(i: PoInput): PoComputed {
  const fx = i.fxRate && i.fxRate > 0 ? i.fxRate : 1;
  const goods = i.lines.map(l => Math.round(l.qty * toPesewas(l.unitCost) * fx)); const goodsSum = goods.reduce((a, b) => a + b, 0);
  const charges = [i.otherCharges, i.freight, i.duty, i.clearing].reduce<number>((s, c) => s + toPesewas(c ?? 0), 0);
  const share = goods.map(g => (goodsSum ? Math.floor(charges * g / goodsSum) : 0)); let left = charges - share.reduce((a, b) => a + b, 0);
  if (goods.length && left > 0) { const big = goods.indexOf(Math.max(...goods)); share[big] += left; left = 0; }
  if (goods.length && !goodsSum && charges) share[0] = charges;
  return {
    lines: i.lines.map((l, k) => ({ lineTotal: fromPesewas(goods[k]), unitLanded: l.qty > 0 ? Math.round((goods[k] + share[k]) / l.qty) / 100 : 0 })),
    goods: fromPesewas(goodsSum), charges: fromPesewas(charges), total: fromPesewas(goodsSum + charges),
  };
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
