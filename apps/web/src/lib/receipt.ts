import { fmtGHS, type Business } from '@limepos/shared';
export interface Receipt { number: string; at: string; lines: { name: string; detail?: string; qty: number; unitPrice: number }[]; total: number; method: string; received?: number; change?: number; reference?: string; attendant: string; customerName?: string; customerPhone?: string; table?: string }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const METHOD: Record<string, string> = { cash: 'Cash', momo: 'Mobile money', card: 'Card', bank: 'Bank transfer', cheque: 'Cheque' };

/** A narrow receipt page that prints on a thermal roll or a normal printer. */
export function receiptHtml(r: Receipt, b: Business): string {
  const rows = r.lines.map(l => `<tr><td>${esc(l.name)}${l.detail ? `<div class="s">${esc(l.detail)}</div>` : ''}<div class="s">${l.qty} × ${l.unitPrice.toFixed(2)}</div></td><td class="n">${(l.qty * l.unitPrice).toFixed(2)}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${esc(r.number)}</title><style>
  body{font:12px/1.4 Arial,sans-serif;color:#000;width:300px;margin:0 auto;padding:12px}h1{font-size:16px;text-align:center;margin:0}.c{text-align:center}.s{font-size:11px;color:#444}
  table{width:100%;border-collapse:collapse;margin:8px 0}td{padding:4px 0;border-bottom:1px dashed #999;vertical-align:top}.n{text-align:right;white-space:nowrap}.t td{border:0;padding:2px 0}.g td{font-weight:700;font-size:14px}@media print{body{padding:0}}</style></head><body>
  ${b.logo ? `<div class="c"><img src="${b.logo}" alt="" style="max-height:64px;max-width:200px"></div>` : ''}<h1>${esc(b.name)}</h1><div class="c s">${[b.address, b.phone, b.tin ? 'TIN ' + b.tin : ''].filter(Boolean).map(esc).join('<br>')}</div>
  <p class="c"><b>RECEIPT ${esc(r.number)}</b><br><span class="s">${when(r.at)}${r.table ? ' · ' + esc(r.table) : ''}<br>Served by ${esc(r.attendant)}${r.customerName ? `<br>Customer: ${esc(r.customerName)}` : ''}</span></p>
  <table>${rows}</table>
  <table class="t"><tr class="g"><td>Total</td><td class="n">${fmtGHS(r.total)}</td></tr><tr><td>Paid by ${esc(METHOD[r.method] ?? r.method)}${r.reference ? ' · ' + esc(r.reference) : ''}</td><td class="n">${fmtGHS(r.received ?? r.total)}</td></tr>${r.change ? `<tr><td>Change</td><td class="n">${fmtGHS(r.change)}</td></tr>` : ''}</table>
  <p class="c s">Thank you for shopping with us.</p>
  <script>addEventListener('load',()=>setTimeout(()=>print(),200))</script></body></html>`;
}
export function printReceipt(r: Receipt, b: Business): boolean {
  const w = window.open('', '_blank'); if (!w) return false;
  w.document.write(receiptHtml(r, b)); w.document.close(); return true;
}
/** Opens WhatsApp with the receipt typed in. Nothing is sent by the app; the cashier taps send. */
export function receiptWhatsappLink(r: Receipt, b: Business): string {
  const out = [`*${b.name}*`, `Receipt ${r.number} · ${when(r.at)}`, ''];
  for (const l of r.lines) out.push(`${l.qty} × ${l.name}${l.detail ? ` (${l.detail})` : ''}  ${fmtGHS(l.qty * l.unitPrice)}`);
  out.push('', `*Total: ${fmtGHS(r.total)}*`, `Paid by ${METHOD[r.method] ?? r.method}${r.reference ? ` (${r.reference})` : ''}`);
  if (r.change) out.push(`Change: ${fmtGHS(r.change)}`);
  if (b.phone) out.push('', `Questions? Call ${b.phone}`);
  out.push('Thank you for shopping with us.');
  const digits = (r.customerPhone ?? '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(out.join('\n'))}`;
}
