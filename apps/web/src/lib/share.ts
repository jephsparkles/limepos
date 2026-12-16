import { fmtGHS, type Business, type Doc } from '@limepos/shared';
/** Opens WhatsApp with the invoice summary typed in. The sender taps send (and can attach the saved PDF). Nothing is sent by the app. */
export function whatsappLink(d: Doc, b: Business): string {
  const what = d.kind === 'quote' ? 'quote' : 'invoice';
  const lines = [`Hello ${d.customerName},`, `Here is your ${what} ${d.number} from ${b.name}.`, `Total: ${fmtGHS(d.total)}`];
  if (d.kind === 'invoice') { if (d.paid > 0) lines.push(`Paid so far: ${fmtGHS(d.paid)}`); lines.push(`Balance due: ${fmtGHS(d.balance)}`); if (d.dueAt) lines.push(`Due by: ${d.dueAt}`); }
  if (d.kind === 'invoice' && b.paymentInfo && d.balance > 0) lines.push(`To pay: ${b.paymentInfo}`);
  if (b.phone) lines.push(`Questions? Call ${b.phone}.`);
  lines.push('Thank you.');
  const digits = (d.customerPhone ?? '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}
