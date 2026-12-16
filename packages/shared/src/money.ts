/** Work in integer pesewas internally to avoid float drift; display as GHS. */
export const toPesewas = (ghs: number) => Math.round(ghs * 100);
export const fromPesewas = (p: number) => p / 100;
export const fmtGHS = (ghs: number) => `GHS ${ghs.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function orderTotal(items: { qty: number; unitPrice: number }[]): number {
  return fromPesewas(items.reduce((s, i) => s + i.qty * toPesewas(i.unitPrice), 0));
}
export function changeDue(total: number, received: number): number {
  return Math.max(0, fromPesewas(toPesewas(received) - toPesewas(total)));
}
