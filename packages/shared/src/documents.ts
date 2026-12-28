import { fromPesewas, toPesewas } from './money';
import type { PaymentMethod, TaxRate } from './types';

export type DocKind = 'quote' | 'invoice';
/** quote: draft→sent is not tracked; open → accepted (converted) | expired | void. invoice: unpaid → part_paid → paid | void. */
export type DocStatus = 'open' | 'accepted' | 'void' | 'unpaid' | 'part_paid' | 'paid' | 'credited';
export interface DocLine { productId?: string; description: string; qty: number; unitPrice: number; unit?: string; lineTotal: number; code?: string; image?: string; unitPriceForeign?: number }
/** A quote priced in another currency: money fields stay in GHS (converted at rate); the foreign price is kept for printing. */
export interface DocFx { currency: string; rate: number }
export interface DocTax { name: string; rate: number; amount: number }
export interface DocPayment { id: string; amount: number; method: PaymentMethod; reference?: string; at: string; by: string; byName: string }
/** A return on an invoice. Append-only: mistakes are fixed with another record, never by editing this one. */
export interface DocCredit { id: string; number: string; at: string; by: string; byName: string; reason?: string; restock: boolean; lines: { index: number; description: string; qty: number; unitPrice: number }[]; subtotal: number; taxes: DocTax[]; amount: number }
export interface Doc {
  id: string; kind: DocKind; number: string; status: DocStatus;
  customerId: string; customerName: string; customerPhone?: string; customerEmail?: string; customerAddress?: string; deliveryAddress?: string; fx?: DocFx;
  lines: DocLine[]; subtotal: number; taxes: DocTax[]; total: number; paid: number; balance: number;
  issuedAt: string; dueAt?: string; validUntil?: string; notes?: string;
  quoteId?: string; invoiceId?: string; payments: DocPayment[]; refunds?: DocPayment[]; credits?: DocCredit[]; credited?: number; refundable?: number; createdBy: string; createdByName: string; voidedAt?: string;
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

/** Recomputes money fields from the records. Money in = payments − refunds; what is owed = total − credit notes. */
export function settle(d: Pick<Doc, 'total' | 'payments' | 'status'> & { refunds?: DocPayment[]; credits?: DocCredit[] }) {
  const sum = (xs: { amount: number }[] = []) => xs.reduce((t, x) => t + toPesewas(x.amount), 0);
  const credited = sum(d.credits), net = toPesewas(d.total) - credited, paid = sum(d.payments) - sum(d.refunds);
  const status: DocStatus = d.status === 'void' ? 'void' : net <= 0 ? 'credited' : paid >= net ? 'paid' : paid > 0 ? 'part_paid' : 'unpaid';
  return { credited: fromPesewas(credited), paid: fromPesewas(paid), balance: fromPesewas(Math.max(0, net - paid)), refundable: fromPesewas(Math.max(0, paid - Math.max(0, net))), status };
}
export const isOverdue = (d: Pick<Doc, 'kind' | 'status' | 'balance' | 'dueAt'>, today: string) => d.kind === 'invoice' && !!d.dueAt && d.dueAt < today && d.balance > 0 && d.status !== 'void';
export const nextCreditNumber = (existing: string[]) => { const max = existing.reduce((m, x) => Math.max(m, Number(x.replace('CRN-', '')) || 0), 0); return `CRN-${String(max + 1).padStart(4, '0')}`; };
