import type { Session } from '@limepos/shared';
import type { Tab } from '../lib/tabs';

export function Facilities() {
  return (
    <div className="page">
      <h2 className="display" style={{ margin: 0 }}>Facilities</h2>
      <section className="card soon"><span className="chip warn">Coming soon</span>
        <h3 className="display" style={{ margin: '8px 0 4px' }}>Look after your premises and equipment</h3>
        <p className="hint" style={{ margin: 0 }}>This is planned for a later release: a register of equipment and vehicles, maintenance schedules and repair requests, and costs per location (showroom, warehouse, branches). Nothing here yet, and nothing is lost in the meantime: use Finance &rarr; Expenses to record rent, repairs and utilities.</p></section>
    </div>
  );
}

const FAQ: { q: string; a: string }[] = [
  { q: 'A sale shows "Syncing"', a: 'The sale is saved on this device and will send as soon as the internet is back. If it later appears in the red box at the top, it was refused (for example no stock left): check it by hand.' },
  { q: 'How do I print or WhatsApp a receipt?', a: 'After a sale is complete, tap Print receipt or WhatsApp receipt. WhatsApp opens with the message typed in; you tap send.' },
  { q: 'How do I send an invoice?', a: 'Open Sales & CRM, then Quotes & invoices. Open the invoice and use Print / save as PDF or Share on WhatsApp.' },
  { q: 'How do I add many products at once?', a: 'Open Inventory and use Import. Download the sample CSV, fill it in, upload it, check the preview, then confirm.' },
  { q: 'How do I add a staff member?', a: 'Open HR & Payroll, add their name, email and role. Give them the sign-in link that appears.' },
  { q: 'I forgot my password', a: 'On the sign-in screen tap "Forgot Password?", or open your account menu, Profile & settings, and send yourself a reset email.' },
];
export function Help({ me, go }: { me: Session; go: (t: Tab) => void }) {
  return (
    <div className="page">
      <h2 className="display" style={{ margin: 0 }}>Help &amp; support</h2>
      <section className="card"><h3 className="display" style={{ margin: '0 0 6px' }}>Common questions</h3>
        {FAQ.map(f => <details key={f.q} className="faq"><summary>{f.q}</summary><p className="hint" style={{ margin: '6px 0 10px' }}>{f.a}</p></details>)}</section>
      <section className="card"><h3 className="display" style={{ margin: '0 0 6px' }}>Need more help?</h3>
        <p style={{ margin: 0 }}>{me.role === 'owner' ? 'You are the owner of this business account.' : 'Ask your manager or the business owner.'} Tip: press <kbd className="kbd">Ctrl</kbd> + <kbd className="kbd">K</kbd> to search for any screen, product or customer.</p>
        <button className="btn ghost small" style={{ marginTop: 10 }} onClick={() => go('profile')}>Open my profile</button></section>
    </div>
  );
}
