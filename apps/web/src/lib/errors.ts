/** Turns an API refusal into a sentence a cashier can act on. */
export function describeError(status: number, body: any, nameOf: (id: string) => string = () => 'an item'): string {
  const code = body?.error as string | undefined;
  if (code === 'insufficient_stock') return `Not enough stock for ${nameOf(body.productId)}${typeof body.stock === 'number' ? ` (only ${body.stock} left)` : ''}. Reduce the quantity.`;
  if (code === 'unavailable') return `${nameOf(body.productId)} is no longer available. Remove it from the order.`;
  if (code === 'overpayment') return `That payment is more than the amount due${typeof body.due === 'number' ? ` (GHS ${body.due.toFixed(2)})` : ''}.`;
  if (code === 'bad_transition') return 'That has already moved on and cannot be changed this way. Refresh the page.';
  const named: Record<string, string> = {
    sku_taken: 'That SKU is already used by another product. SKUs must be unique.',
    m2_needs_box: 'Square metres per box only applies to products sold by the box.',
    tables_not_available: 'This business does not take table orders.',
    customer_not_found: 'That customer no longer exists. Pick another or clear the customer.',
    email_in_use: 'That email already belongs to another business on Lime POS.',
    already_staff: 'That person is already on your team.',
    role_not_available: 'That role is not available for your type of business.',
    cannot_change_self: 'You cannot change your own account here.',
    cannot_change_owner: 'The owner account cannot be changed here.',
    import_has_errors: 'The file still has errors. Fix them and upload again.',
    bad_phone: 'Enter a phone number like 024 555 0142.',
    already_has_business: 'This account already belongs to a business.',
    unknown_product: 'One of the products no longer exists. Remove that line.',
    line_needs_price_and_description: 'Every line needs a description and a price.',
    not_convertible: 'Only an open quote can be turned into an invoice.',
    not_payable: 'This invoice cannot take payments (it is paid in full or cancelled).',
    reference_required: 'Enter the MoMo transaction ID or card approval code (at least 4 characters).',
    has_payments: 'This invoice already has payments, so it cannot be cancelled.',
    already_invoiced: 'This quote has already been turned into an invoice.',
    bad_date: 'Dates must look like 2026-12-31.',
    not_creditable: 'This invoice cannot be credited (it is cancelled or already fully credited).',
    credit_exceeds_invoice: 'You cannot return more than was sold on that line.',
    bad_credit_line: 'One of the return lines is not valid.',
    refund_exceeds_credit: 'You can only refund money the customer has overpaid after the credit note.',
    site_address_required: 'Enter the site address. This customer has none saved.',
    invoice_not_found: 'That invoice was not found or has been cancelled.',
    invoice_customer_mismatch: 'That invoice belongs to a different customer.',
    assignee_not_available: 'That person cannot be assigned (disabled, or kitchen staff).',
    job_closed: 'This job is finished or cancelled, so it cannot be changed. Create a new job.',
    supplier_not_found: 'That supplier no longer exists.',
    not_receivable: 'This order is already fully received or cancelled.',
    receive_exceeds_order: 'You cannot receive more than was ordered. Check the quantities.',
    bad_receive_line: 'One of the received lines is not valid.',
    po_has_activity: 'Goods or payments are already recorded on this order, so it cannot be cancelled.',
    future_date: 'The date cannot be in the future.',
    reason_required: 'Give a short reason (at least 3 letters).',
    bad_period: 'The start date must be before the end date.',
    business_not_set_up: 'This business has not been set up yet.',
  };
  if (code && named[code]) return named[code];
  if (status === 400) return 'Some details are not valid. Check the quantities, phone number and payment reference.';
  if (status === 401) return 'Your session expired. Sign out and sign in again, then retry.';
  if (status === 403) return 'You do not have permission to do that. Ask a manager.';
  if (status === 404) return 'The server could not find that order.';
  return `The server refused this request (code ${status}).`;
}

/** For caught errors: an HTTP refusal explains itself; anything else means the server could not be reached at all. */
export const errText = (e: unknown, nameOf?: (id: string) => string): string => {
  const x = e as { status?: number; body?: unknown };
  return typeof x?.status === 'number' ? describeError(x.status, x.body, nameOf) : 'Cannot reach the server. Check your internet connection and that the API is running.';
};
