import { computeTotals, fmtGHS, type Business, type Doc } from '@limepos/shared';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const day = (iso?: string) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const LABEL: Record<Doc['status'], string> = { open: 'OPEN', accepted: 'ACCEPTED', credited: 'CREDITED', void: 'CANCELLED', unpaid: 'UNPAID', part_paid: 'PART PAID', paid: 'PAID' };
const mix = (hex: string, t: number) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * t)); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); };
export const DEFAULT_TERMS = ['This proforma invoice is a quotation and is subject to confirmation by us.', 'Payment may be made by cash, cheque or bank transfer using the account details stated above.', 'All sales are final and non-refundable, except where otherwise required by applicable law or agreed in writing.', 'Customers are requested to inspect delivered items before signing the delivery note. We cannot accept responsibility for shortages reported after sign-off.', 'Any additional terms agreed in writing between the customer and the company will apply to this transaction.'];
const num = (n: number) => n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A self-contained printable page in the proforma layout. Everything is escaped: names and notes come from users. */
export function docHtml(d: Doc, b: Business, opts: { print?: boolean } = {}): string {
  const accent = /^#[0-9a-fA-F]{6}$/.test(b.brandColor ?? '') ? b.brandColor! : '#6B4A32'; const tint = mix(accent, 0.9); const soft = mix(accent, 0.8);
  const fx = d.fx; const cur = fx?.currency;
  const title = d.kind === 'quote' ? 'PROFORMA INVOICE' : 'INVOICE';
  // In a foreign-currency quote the columns show that currency; the amount due is in cedis.
  const price = (l: Doc['lines'][number]) => fx && l.unitPriceForeign !== undefined ? l.unitPriceForeign : l.unitPrice;
  const amt = (l: Doc['lines'][number]) => Math.round(l.qty * price(l) * 100) / 100;
  const ft = fx ? computeTotals(d.lines.map(l => ({ qty: l.qty, unitPrice: price(l) })), d.taxes.map(t => ({ name: t.name, rate: t.rate }))) : undefined;
  const sub = ft ? ft.subtotal : d.subtotal; const taxRows = (ft ? ft.taxes : d.taxes).map(t => `<tr><td class="lab">${esc(t.name)} (${t.rate}%)</td><td class="n">${num(t.amount)}</td></tr>`).join('');
  const anyImg = d.lines.some(l => l.image); const anyCode = d.lines.some(l => l.code);
  const rows = d.lines.map((l, i) => `<tr><td class="c">${String(i + 1).padStart(2, '0')}</td><td>${esc(l.description)}</td>${anyCode ? `<td class="c">${esc(l.code ?? '')}</td>` : ''}${anyImg ? `<td class="c">${l.image ? `<img src="${l.image}" alt="" style="max-width:54px;max-height:40px">` : ''}</td>` : ''}<td class="c">${l.qty}${l.unit && l.unit !== 'each' ? ' ' + esc(l.unit) : ''}</td><td class="n">${num(price(l))}</td><td class="n">${num(amt(l))}</td></tr>`).join('');
  const creds = (d.credits ?? []).map(c => `<tr><td class="lab">Credit note ${esc(c.number)}${c.reason ? ' · ' + esc(c.reason) : ''}</td><td class="n">−${c.amount.toFixed(2)}</td></tr>`).join('');
  const refs = (d.refunds ?? []).map(p => `<tr><td class="lab">Refund ${day(p.at)} · ${esc(p.method)}</td><td class="n">−${p.amount.toFixed(2)}</td></tr>`).join('');
  const pays = d.payments.map(p => `<tr><td class="lab">${day(p.at)} · ${esc(p.method)}${p.reference ? ' · ' + esc(p.reference) : ''}</td><td class="n">${p.amount.toFixed(2)}</td></tr>`).join('');
  const terms = (b.terms?.trim() ? b.terms.split('\n').map(x => x.trim()).filter(Boolean) : DEFAULT_TERMS).map((t, i) => `<li>${esc(t)}</li>`).join('');
  const pay = (b.paymentInfo ?? '').split(/\n|·/).map(x => x.trim()).filter(Boolean).map(x => `<div>${esc(x)}</div>`).join('');
  
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.number)} · ${esc(b.name)}</title><style>
  *{box-sizing:border-box}body{font:12px/1.45 Arial,sans-serif;color:#2A2420;margin:0 auto;padding:28px;max-width:794px;background:#fff}
  .bar{background:${accent};color:#fff;font-size:22px;font-weight:700;padding:9px 12px;letter-spacing:.3px}
  .hd{display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #D8D2CC}.hd>div{padding:7px 4px;border-bottom:1px solid #E6E0DA}.hd>div:last-child,.hd>div:nth-last-child(2){border-bottom:0}.right{text-align:right}
  .ttl{background:${tint};font-size:17px;font-weight:700;color:${accent};text-align:center;padding:9px}.logo{max-height:54px;max-width:180px;display:block;margin-bottom:6px}
  .parties{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:16px 0}.pt{display:grid;grid-template-columns:90px 1fr;gap:0}.pt .k{background:${tint};padding:8px;font-weight:700;font-size:11px;color:#4A3F37}.pt .v{padding:8px}
  table{border-collapse:collapse;width:100%}.items th{background:${accent};color:#fff;font-size:10.5px;padding:8px 6px;text-align:center}.items th:nth-child(2){text-align:left}
  .items td{padding:9px 6px;border-bottom:1px solid #DDD6CF;vertical-align:middle}.c{text-align:center}.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  .low{display:grid;grid-template-columns:1fr 330px;gap:28px;margin-top:20px;align-items:start}.ph{background:${accent};color:#fff;font-weight:700;padding:7px 10px;display:inline-block;margin-bottom:8px}
  .tot td{padding:6px 8px;background:${tint};border-bottom:2px solid #fff}.tot td.lab{font-weight:700;font-size:11px;color:#4A3F37}.tot .due td{background:${accent};color:#fff;font-weight:700;font-size:14px}
  .stamp{display:inline-block;border:2px solid ${accent};color:${accent};padding:1px 8px;font-weight:700;border-radius:5px;font-size:11px}
  .th{background:${accent};color:#fff;font-weight:700;padding:7px 10px;margin-top:22px}ol.terms{margin:8px 0 0;padding-left:20px;font-size:11px}ol.terms li{padding:4px 0;border-bottom:1px solid #E6E0DA}
  .thanks{font-style:italic;font-weight:700;color:#6B5E54;margin-top:12px}@media print{body{padding:0}}</style></head><body>
  <div class="bar">${esc(b.name).toUpperCase()}</div>
  <div class="hd"><div>${b.logo ? `<img class="logo" src="${b.logo}" alt="">` : ''}${b.phone ? `Tel: ${esc(b.phone)}` : ''}</div><div class="ttl">${title} <span class="stamp">${LABEL[d.status]}</span></div>
  <div>${b.email ? `Email:<br>${esc(b.email)}` : ''}</div><div class="right"><b>${d.kind === 'quote' ? 'Quote' : 'Invoice'} No.</b> <b style="font-size:14px">${esc(d.number)}</b></div>
  <div>${b.address ? `Billing address: ${esc(b.address)}` : ''}${b.tin ? `<br>TIN: ${esc(b.tin)}` : ''}</div><div class="right"><b>Date</b> ${day(d.issuedAt)}${d.dueAt ? `<br>Due ${esc(d.dueAt)}` : ''}${d.validUntil ? `<br>Valid until ${esc(d.validUntil)}` : ''}</div></div>
  <div class="parties"><div class="pt"><div class="k">BILL TO</div><div class="v"><b style="font-size:13px">${esc(d.customerName)}</b><br>${[d.customerAddress, d.customerPhone].filter(Boolean).map(esc).join('<br>')}</div></div>
  <div class="pt"><div class="k">DELIVER TO</div><div class="v">${d.deliveryAddress ? esc(d.deliveryAddress) : '<span style="color:#8A7F76">Delivery location</span>'}</div></div></div>
  <table class="items"><thead><tr><th style="width:40px">NO.</th><th>ITEM / SERVICE DESCRIPTION</th>${anyCode ? '<th>CODE</th>' : ''}${anyImg ? '<th>PICTURE</th>' : ''}<th>QTY</th><th>UNIT PRICE${cur ? ` (${esc(cur)})` : ' (GHS)'}</th><th>AMOUNT${cur ? ` (${esc(cur)})` : ' (GHS)'}</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="low"><div><div class="ph">PAYMENT DETAILS</div><div>${pay || '<span style="color:#8A7F76">Ask us how to pay.</span>'}</div></div>
  <table class="tot"><tr><td class="lab">Subtotal${cur ? ` (${esc(cur)})` : ''}</td><td class="n">${num(sub)}</td></tr>${taxRows}${fx && ft ? `<tr><td class="lab">Total (${esc(cur)})</td><td class="n"><b>${num(ft.total)}</b></td></tr><tr><td class="lab">Rate</td><td class="n">1 ${esc(cur)} = GHS ${fx.rate}</td></tr>` : ''}
  <tr class="due"><td class="lab" style="color:#fff">TOTAL AMOUNT DUE</td><td class="n">${fmtGHS(d.total)}</td></tr>
  ${d.kind === 'invoice' ? `${creds}${pays}${refs}<tr><td class="lab">Paid</td><td class="n">${d.paid.toFixed(2)}</td></tr><tr class="due"><td class="lab" style="color:#fff">BALANCE DUE</td><td class="n">${fmtGHS(d.balance)}</td></tr>` : ''}</table></div>
  ${d.notes ? `<p style="margin:14px 0 0"><b>Notes</b><br>${esc(d.notes)}</p>` : ''}
  <div class="th">TERMS &amp; CONDITIONS</div><ol class="terms">${terms}</ol><div class="thanks">Thank you for choosing ${esc(b.name)}.</div>
  ${opts.print === false ? '' : `<script>addEventListener('load',()=>setTimeout(()=>print(),300))</script>`}</body></html>`;
}
export function printDoc(d: Doc, b: Business): boolean {
  const w = window.open('', '_blank'); if (!w) return false;   // popup blocked
  w.document.write(docHtml(d, b)); w.document.close(); return true;
}
