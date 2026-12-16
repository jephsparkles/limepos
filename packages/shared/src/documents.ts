import { fromPesewas, toPesewas } from './money';
import type { PaymentMethod, TaxRate } from './types';

export type DocKind = 'quote' | 'invoice';
/** quote: draft→sent is not tracked; open → accepted (converted) | expired | void. invoice: unpaid → part_paid → paid | void. */
export type DocStatus = 'open' | 'accepted' | 'void' | 'unpaid' | 'part_paid' | 'paid';
export interface DocLine { productId?: string; description: string; qty: number; unitPrice: number; unit?: string; lineTotal: number }
export interface DocTax { name: string; rate: number; amount: number }
export interface DocPayment { id: string; amount: number; method: PaymentMethod; reference?: string; at: string; by: string; byName: string }
export interface Doc {
  id: string; kind: DocKind; number: string; status: DocStatus;
  customerId: string; customerName: string; customerPhone?: string; customerAddress?: string;
  lines: DocLine[]; subtotal: number; taxes: DocTax[]; total: number; paid: number; balance: number;
  issuedAt: string; dueAt?: string; validUntil?: string; notes?: string;
  quoteId?: string; invoiceId?: string; payments: DocPayment[]; createdBy: string; createdByName: string; voidedAt?: string;
}

/** Money is added in whole pesewas so 0.1 + 0.2 never drifts. Tax is on the subtotal and rounded per tax line. */
export function computeTotals(lines: { qty: number; unitPrice: number }[], taxes: TaxRate[] = []) {
  const sub = lines.reduce((s, l) => s + Math.round(l.qty * toPesewas(l.unitPrice)), 0);
  const t = taxes.map(x => ({ name: x.name, rate: x.rate, amount: Math.round(sub * x.rate / 100) }));
  const total = sub + t.reduce((s, x) => s + x.amount, 0);
  return { subtotal: fromPesewas(sub), taxes: t.map(x => ({ ...x, amount: fromPesewas(x.amount) })), total: fromPesewas(total) };
}
export const lineTotal = (qty: number, unitPrice: number) => fromPesewas(Math.round(qty * toPesewas(unitPrice)));
export const docNumber = (kind: DocKind, n: number) => `${kind === 'quote' ? 'QTE' : 'INV'}-${String(n).padStart(4, '0')}`;
export const nextDocNumber = (kind: DocKind, existing: string[]) => {
  const prefix = kind === 'quote' ? 'QTE-' : 'INV-';
  const max = existing.filter(x => x.startsWith(prefix)).reduce((m, x) => Math.max(m, Number(x.slice(prefix.length)) || 0), 0);
  return docNumber(kind, max + 1);
};
export const balanceOf = (total: number, paid: number) => fromPesewas(Math.max(0, toPesewas(total) - toPesewas(paid)));
export const statusAfterPayment = (total: number, paid: number): DocStatus => toPesewas(paid) >= toPesewas(total) ? 'paid' : paid > 0 ? 'part_paid' : 'unpaid';
