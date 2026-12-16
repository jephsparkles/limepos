import { fmtGHS, type Business, type Doc } from '@limepos/shared';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const day = (iso?: string) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const LABEL: Record<Doc['status'], string> = { open: 'OPEN', accepted: 'ACCEPTED', credited: 'CREDITED', void: 'CANCELLED', unpaid: 'UNPAID', part_paid: 'PART PAID', paid: 'PAID' };

/** A self-contained printable page. Everything is escaped: names and notes come from users. */
export function docHtml(d: Doc, b: Business): string {
  const accent = /^#[0-9a-fA-F]{6}$/.test(b.brandColor ?? '') ? b.brandColor : '#4F6B0A';
  const title = d.kind === 'quote' ? 'QUOTE' : 'INVOICE';
  const rows = d.lines.map(l => `<tr><td>${esc(l.description)}</td><td class="n">${l.qty}${l.unit && l.unit !== 'each' ? ' ' + esc(l.unit) : ''}</td><td class="n">${l.unitPrice.toFixed(2)}</td><td class="n">${l.lineTotal.toFixed(2)}</td></tr>`).join('');
  const taxes = d.taxes.map(t => `<tr><td>${esc(t.name)} (${t.rate}%)</td><td class="n">${t.amount.toFixed(2)}</td></tr>`).join('');
  const creds = (d.credits ?? []).map(c => `<tr><td>Credit note ${esc(c.number)}${c.reason ? ' · ' + esc(c.reason) : ''}</td><td class="n">−${c.amount.toFixed(2)}</td></tr>`).join('');
  const refs = (d.refunds ?? []).map(p => `<tr><td>Refund ${day(p.at)} · ${esc(p.method)}</td><td class="n">−${p.amount.toFixed(2)}</td></tr>`).join('');
  const pays = d.payments.map(p => `<tr><td>${day(p.at)} · ${esc(p.method)}${p.reference ? ' · ' + esc(p.reference) : ''}</td><td class="n">${p.amount.toFixed(2)}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.number)} · ${esc(b.name)}</title><style>
  body{font:13px/1.45 Arial,sans-serif;color:#1A1F0E;margin:0;padding:32px;max-width:780px;margin:auto}h1{font-size:26px;margin:0;color:${accent}}
  .top{display:flex;justify-content:space-between;gap:24px;border-bottom:3px solid ${accent};padding-bottom:14px;margin-bottom:16px}.biz{font-size:12px;color:#444}
  table{border-collapse:collapse;width:100%;margin:10px 0}th{background:#EEF4DC;text-align:left;padding:8px;font-size:12px}td{padding:8px;border-bottom:1px solid #E3E8D3;vertical-align:top}.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  .tot{width:300px;margin-left:auto}.tot td{border:0;padding:4px 8px}.grand td{font-weight:700;font-size:15px;border-top:2px solid #1A1F0E}.stamp{display:inline-block;border:2px solid ${accent};color:${accent};padding:2px 10px;font-weight:700;border-radius:6px}
  .meta{display:flex;justify-content:space-between;gap:24px}.foot{margin-top:24px;font-size:12px;color:#444;border-top:1px solid #E3E8D3;padding-top:10px}@media print{body{padding:0}}</style></head><body>
  <div class="top"><div>${b.logo ? `<img src="${b.logo}" alt="" style="max-height:64px;max-width:200px;display:block;margin-bottom:6px">` : ''}<b style="font-size:18px">${esc(b.name)}</b><div class="biz">${[b.address, b.phone, b.email].filter(Boolean).map(esc).join('<br>')}${b.tin ? `<br>TIN: ${esc(b.tin)}` : ''}</div></div>
  <div style="text-align:right"><h1>${title}</h1><div><b>${esc(d.number)}</b></div><div class="stamp">${LABEL[d.status]}</div></div></div>
  <div class="meta"><div><div class="biz">BILL TO</div><b>${esc(d.customerName)}</b><div class="biz">${[d.customerAddress, d.customerPhone].filter(Boolean).map(esc).join('<br>')}</div></div>
  <div style="text-align:right" class="biz">Date: ${day(d.issuedAt)}${d.dueAt ? `<br>Due: ${esc(d.dueAt)}` : ''}${d.validUntil ? `<br>Valid until: ${esc(d.validUntil)}` : ''}</div></div>
  <table><thead><tr><th>Description</th><th class="n">Qty</th><th class="n">Price</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <table class="tot"><tr><td>Subtotal</td><td class="n">${d.subtotal.toFixed(2)}</td></tr>${taxes}<tr class="grand"><td>Total</td><td class="n">${fmtGHS(d.total)}</td></tr>
  ${d.kind === 'invoice' ? `${creds}${pays}${refs}<tr><td>Paid</td><td class="n">${d.paid.toFixed(2)}</td></tr><tr class="grand"><td>Balance due</td><td class="n">${fmtGHS(d.balance)}</td></tr>` : ''}</table>
  ${d.notes ? `<p><b>Notes</b><br>${esc(d.notes)}</p>` : ''}
  <div class="foot">${b.paymentInfo ? `<b>How to pay:</b> ${esc(b.paymentInfo)}<br>` : ''}${d.kind === 'quote' ? 'This quote is not an invoice. Prices are subject to stock availability.' : 'Thank you for your business.'}</div>
  <script>addEventListener('load',()=>setTimeout(()=>print(),200))</script></body></html>`;
}
export function printDoc(d: Doc, b: Business): boolean {
  const w = window.open('', '_blank'); if (!w) return false;   // popup blocked
  w.document.write(docHtml(d, b)); w.document.close(); return true;
}
