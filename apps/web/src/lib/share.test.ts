import { describe, it, expect } from 'vitest';
import { whatsappLink } from './share';
const biz = { name: 'Tile Hub', phone: '0245550000', paymentInfo: 'MoMo 024 555 0000' } as never;
const inv = { kind: 'invoice', number: 'INV-0001', customerName: 'Ama', customerPhone: '+233205550102', total: 851, paid: 400, balance: 451, dueAt: '2026-12-31' } as never;
describe('whatsappLink', () => {
  it('goes to the customer number with the balance and how to pay', () => {
    const u = whatsappLink(inv, biz); expect(u.startsWith('https://wa.me/233205550102?text=')).toBe(true);
    const t = decodeURIComponent(u.split('text=')[1]); for (const x of ['INV-0001', 'Balance due: GHS 451.00', 'Paid so far: GHS 400.00', 'MoMo 024 555 0000', 'Due by: 2026-12-31']) expect(t).toContain(x);
  });
  it('without a customer phone it lets the sender choose the contact', () => expect(whatsappLink({ ...(inv as object), customerPhone: undefined } as never, biz).startsWith('https://wa.me/?text=')).toBe(true));
});
