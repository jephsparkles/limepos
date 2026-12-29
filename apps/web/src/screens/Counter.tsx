import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { orderTotal, changeDue, fmtGHS, canWithGrants, PAYMENT_METHODS, METHOD_INFO, type Business, type Customer, type Module, type PaymentMethod, type Product, type Session } from '@limepos/shared';
import { api, sendSale } from '../lib/api';
import { newRef } from '../lib/outbox';
import { readCatalogue, writeCatalogue, variantOf } from '../lib/catalogue';
import { receiptImage } from '../lib/receiptImage';
import { printReceipt, receiptWhatsappLink, type Receipt } from '../lib/receipt';
import { blockReason, normalizePhone, parseAmount, quickCash } from '../lib/checkout';

interface Line { productId: string; qty: number }
type Mode = 'counter' | 'table';
const TABLES = Array.from({ length: 12 }, (_, i) => `T${i + 1}`);   // TODO: load from business settings when the tables API exists
type Pay = PaymentMethod | 'credit';   // credit is not money received: it makes an invoice the customer pays later
const METHODS: { id: Pay; label: string }[] = [...PAYMENT_METHODS.map(id => ({ id, label: METHOD_INFO[id].short })), { id: 'credit', label: 'Credit' }];

export function Counter({ me, modules, business, onChange }: { me: Session; modules: Module[]; business: Business; onChange: () => void }) {
  const tablesOn = modules.includes('tables');   // restaurants only
  const [products, setProducts] = useState<Product[]>(readCatalogue);
  const [load, setLoad] = useState<'loading' | 'ok' | 'failed'>('loading');
  const [cat, setCat] = useState('All'); const [q, setQ] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [mode, setMode] = useState<Mode>('counter'); const [table, setTable] = useState('');
  const [method, setMethod] = useState<Pay>('cash'); const [receivedText, setReceivedText] = useState(''); const [reference, setReference] = useState('');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [phone, setPhone] = useState(''); const [phoneTouched, setPhoneTouched] = useState(false);
  const [notice, setNotice] = useState(''); const [undo, setUndo] = useState<Line[] | null>(null);
  const [error, setError] = useState(''); const [done, setDone] = useState<{ text: string; change?: number; queued: boolean; receipt?: Receipt } | null>(null);
  const [busy, setBusy] = useState(false); const [cartOpen, setCartOpen] = useState(false);
  const busyRef = useRef(false);
  const [img, setImg] = useState<Blob | null>(null);
  useEffect(() => { setImg(null); if (done?.receipt) receiptImage(done.receipt, business).then(setImg).catch(() => setImg(null)); }, [done?.receipt]);   // eslint-disable-line react-hooks/exhaustive-deps
  async function shareImage(r: Receipt) {
    if (!img) return; const file = new File([img], `receipt-${r.number}.png`, { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: `Receipt ${r.number}` }); return; } } catch (e) { if ((e as Error).name === 'AbortError') return; }
    // No share sheet (most computers): copy the picture, save it, and open the customer's WhatsApp chat so it can be pasted or attached.
    let copied = false; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': img })]); copied = true; } catch { /* clipboard not allowed */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(img); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    const digits = (r.customerPhone ?? '').replace(/\D/g, ''); window.open(`https://wa.me/${digits}`, '_blank', 'noopener');
    setNotice(copied ? 'Receipt picture copied. In WhatsApp, click the message box and press Ctrl+V, then send.' : 'Receipt picture saved to your downloads. In WhatsApp, attach it and send.');
  }
  const attempt = useRef<{ id: string; orderRef: string; payRef: string } | null>(null);   // stable ids so a retry can never double-create

  const refresh = useCallback(() => { setLoad(l => (l === 'ok' ? l : 'loading')); return api.products().then(p => { setProducts(p); writeCatalogue(p); setLoad('ok'); }).catch(() => setLoad('failed')); }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { if (!notice && !undo) return; const t = setTimeout(() => { setNotice(''); setUndo(null); }, 6000); return () => clearTimeout(t); }, [notice, undo]);

  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const live = useMemo(() => lines.filter(l => byId.has(l.productId)), [lines, byId]);
  useEffect(() => { if (live.length !== lines.length) { setLines(live); setNotice('An item was taken off the menu, so it was removed from your order.'); } }, [live, lines.length]);

  const cats = ['All', ...new Set(products.map(p => p.category))];
  const shown = products.filter(p => (cat === 'All' || p.category === cat) && [p.name, p.sku, p.group, p.size, p.finish].some(v => v?.toLowerCase().includes(q.trim().toLowerCase())));
  const total = orderTotal(live.map(l => ({ qty: l.qty, unitPrice: byId.get(l.productId)!.price })));
  const count = live.reduce((s, l) => s + l.qty, 0);
  const qtyOf = (id: string) => live.find(l => l.productId === id)?.qty ?? 0;
  const phoneRes = normalizePhone(customer ? '' : phone); const phoneOk = phoneRes.ok;
  const rec = parseAmount(receivedText);
  const credit = method === 'credit' && mode === 'counter';
  const block = credit ? (live.length === 0 ? 'Tap a product to start an order.' : !customer ? 'Choose a registered customer to sell on credit.' : null) : blockReason({ hasItems: live.length > 0, mode, table, method: method === 'credit' ? 'cash' : method, total, received: rec, receivedText, reference, phoneOk });

  const touch = () => { attempt.current = null; setError(''); setDone(null); };       // any change to the sale starts a fresh attempt
  const flash = (msg: string, restore?: Line[]) => { setNotice(msg); setUndo(restore ?? null); };

  function setQty(id: string, d: number) {
    const p = byId.get(id); if (!p) return; touch();
    const cap = p.trackStock ? p.stock : 999; const cur = qtyOf(id); let next = cur + d;
    if (next > cap) { next = cap; flash(cap === 0 ? `${p.name} is sold out.` : `Only ${cap} ${p.name} in stock.`); }
    if (next <= 0) { setLines(live.filter(l => l.productId !== id)); flash(`${p.name} removed.`, live); return; }
    setLines(cur ? live.map(l => l.productId === id ? { ...l, qty: next } : l) : [...live, { productId: id, qty: next }]);
  }
  const clearOrder = () => { touch(); flash('Order cleared.', live); setLines([]); };
  const restore = () => { if (undo) { touch(); setLines(undo); setUndo(null); setNotice(''); } };
  const pickMode = (m: Mode) => { touch(); setMode(m); };

  async function finish() {
    if (block || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try {
      attempt.current ??= { id: crypto.randomUUID(), orderRef: newRef(), payRef: newRef() };
      const a = attempt.current;
      if (credit) {
        const due = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
        try {
          const d = await api.createDoc({ kind: 'invoice', customerId: customer!.id, lines: live.map(l => ({ productId: l.productId, qty: l.qty })), dueAt: due });
          setDone({ text: `On credit: invoice ${d.number} for ${customer!.name}, ${fmtGHS(d.total)}, due ${due}. It is now in Customer receivables.`, queued: false });
          attempt.current = null; setLines([]); setReceivedText(''); setReference(''); setPhone(''); setPhoneTouched(false); setCustomer(null); setCartOpen(false); setMethod('cash'); onChange(); refresh();
        } catch (e) { setError((e as { body?: { error?: string } }).body?.error === 'insufficient_stock' ? 'Not enough stock for one of the items.' : 'The credit sale could not be saved. Check your connection and try again.'); }
        return;
      }
      const order = { id: a.id, clientRef: a.orderRef, kind: mode, table: mode === 'table' ? table : undefined, customerId: customer?.id, customerPhone: !customer && phoneRes.ok ? phoneRes.value : undefined, items: live.map(l => ({ productId: l.productId, qty: l.qty })) };
      const payment = mode === 'table' ? null : { clientRef: a.payRef, method: method as PaymentMethod, amount: method === 'cash' ? rec! : total, reference: method === 'cash' ? undefined : reference.trim() };
      const r = await sendSale(order, payment, id => byId.get(id)?.name ?? 'an item');
      if (r.kind === 'rejected') { setError(r.step === 'payment' ? `The order was saved but the payment was refused: ${r.message}` : r.message); return; }
      const change = mode === 'counter' && method === 'cash' ? changeDue(total, rec!) : undefined;
      const receipt: Receipt = { number: a.id.slice(0, 8).toUpperCase(), at: new Date().toISOString(), lines: live.map(l => { const p = byId.get(l.productId)!; return { name: p.name, detail: variantOf(p) || undefined, qty: l.qty, unitPrice: p.price }; }), total, method, received: method === 'cash' ? rec! : total, change, reference: method === 'cash' ? undefined : reference.trim() || undefined, attendant: me.name, customerName: customer?.name, customerPhone: customer?.phone ?? (phoneRes.ok ? phoneRes.value : undefined), table: mode === 'table' ? table : undefined };
      setDone({ text: mode === 'table' ? `Sent to the kitchen and bar for ${table}.` : 'Sale complete.', change, queued: r.kind === 'queued', receipt: mode === 'table' ? undefined : receipt });
      attempt.current = null; setLines([]); setReceivedText(''); setReference(''); setTable(''); setPhone(''); setPhoneTouched(false); setCustomer(null); setCartOpen(false); onChange();
      refresh();
    } finally { busyRef.current = false; setBusy(false); }
  }
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); finish(); } };
  const label = mode === 'table' ? 'Send to kitchen & bar' : credit ? 'Create credit invoice' : `Complete sale · ${fmtGHS(total)}`;

  return (
    <div className="layout counter">
      <section className="main" aria-label="Products">
        <div className="toolbar">
          <input className="field" aria-label="Search products" placeholder="Search products" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 200px' }} />
          {q && <button className="pill" onClick={() => setQ('')} aria-label="Clear search">Clear</button>}
          {cats.map(c => <button key={c} className="pill" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
        </div>
        <div className="grid">
          {shown.map(p => {
            const out = !p.available || (p.trackStock && p.stock <= 0); const low = !out && p.trackStock && p.stock <= p.lowStockAt; const n = qtyOf(p.id);
            return (
              <button key={p.id} className={`prod${out ? ' out' : ''}`} disabled={out} onClick={() => { setQty(p.id, 1); if (q) setQ(''); }}
                aria-label={`${out ? '' : 'Add '}${p.name}${variantOf(p) ? ` ${variantOf(p)}` : ''}, ${fmtGHS(p.price)}${p.unit && p.unit !== 'each' ? ` per ${p.unit}` : ''}${out ? ', sold out' : low ? `, ${p.stock} left` : ''}`}>
                <span style={{ fontWeight: 600 }}>{p.name}</span>
                {variantOf(p) && <span className="hint">{variantOf(p)}</span>}
                <span className="mono">{p.price.toFixed(2)}{p.unit && p.unit !== 'each' ? <span className="hint"> / {p.unit}</span> : null}</span>
                {out ? <span className="low">Sold out</span> : low ? <span className="low">{p.stock} left</span> : !p.trackStock ? <span className="hint">Not tracked</span> : null}
                {n > 0 && <span className="incart">{n} in order</span>}
              </button>
            );
          })}
        </div>
        {!shown.length && products.length > 0 && <p className="hint">No products match "{q}".</p>}
        {!products.length && (
          <div className="empty" role="status">
            {load === 'loading' ? 'Loading your menu…' : load === 'failed' ? <>Can't load the menu. Connect to the internet once to download it, then it works offline. <button className="pill" onClick={refresh}>Try again</button></> : 'No products yet. Ask a manager to add products.'}
          </div>
        )}
      </section>

      <aside className={`side card cart${cartOpen ? ' open' : ''}`} aria-label="Current order">
        <div className="cart-msgs">
          {error && <div className="msg err" role="alert"><b>Not saved.</b> {error}</div>}
          {done && (
            <div className="msg ok" role="status">
              <b>{done.text}</b>
              {done.change !== undefined && <div>Give change <span className="mono big">{fmtGHS(done.change)}</span></div>}
              {done.queued && <div>Saved on this device. It will send when you're back online.</div>}
              {done.receipt && <div className="quick" style={{ margin: '8px 0' }}>
                <button className="btn ghost small" onClick={() => { if (!printReceipt(done.receipt!, business)) setNotice('Allow pop-ups for this site to print the receipt.'); }}>🖨️ Print receipt</button>
                <button className="btn ghost small" disabled={!img} onClick={() => shareImage(done.receipt!)}>📷 Send receipt as picture</button>
                <a className="btn ghost small" href={receiptWhatsappLink(done.receipt, business)} target="_blank" rel="noreferrer">💬 WhatsApp as text</a>
              </div>}
              {done.receipt && !done.receipt.customerPhone && <div className="hint">No customer number was entered. WhatsApp will ask who to send it to.</div>}
              <button className="btn small" onClick={() => setDone(null)}>Start next sale</button>
            </div>
          )}
          {notice && <div className="msg note" role="status">{notice} {undo && <button className="linkbtn" onClick={restore}>Undo</button>}</div>}
        </div>

        <div className="cart-bar">
          <span><b>{count} item{count === 1 ? '' : 's'}</b> · <span className="mono">{fmtGHS(total)}</span></span>
          <button className="btn small" aria-expanded={cartOpen} aria-controls="cart-body" onClick={() => setCartOpen(o => !o)}>{cartOpen ? 'Hide order' : 'Review & pay'}</button>
        </div>

        <div id="cart-body" className="cart-body">
          <div className="row"><h2 className="display" style={{ margin: 0, fontSize: 18 }}>Order{count ? ` · ${count} item${count === 1 ? '' : 's'}` : ''}</h2><span className="hint">Taken by {me.name}</span></div>
          {live.length === 0 && <p className="hint" style={{ margin: 0 }}>Tap a product to start.</p>}
          {live.map(l => { const p = byId.get(l.productId)!; return (
            <div key={l.productId} className="row line">
              <div><div style={{ fontWeight: 600 }}>{p.name}</div>{variantOf(p) && <div className="hint">{variantOf(p)}</div>}<div className="mono hint">{fmtGHS(p.price * l.qty)}{p.m2PerBox ? ` · ${(l.qty * p.m2PerBox).toFixed(2)} m²` : ''}</div></div>
              <span className="qty"><button aria-label={`Remove one ${p.name}`} onClick={() => setQty(l.productId, -1)}>−</button><span className="mono" aria-label={`${l.qty} ${p.name}`}>{l.qty}</span><button aria-label={`Add one ${p.name}`} onClick={() => setQty(l.productId, 1)}>+</button></span>
            </div>); })}
          {live.length > 0 && <button className="linkbtn" onClick={clearOrder} style={{ alignSelf: 'flex-start' }}>Clear order</button>}
          <div className="row"><span className="display">Total</span><span className="mono" style={{ fontSize: 26 }} aria-live="polite">{fmtGHS(total)}</span></div>

          {tablesOn && <div role="group" aria-label="Order type" className="seg">
            <button className="pill" aria-pressed={mode === 'counter'} onClick={() => pickMode('counter')}>Counter sale</button>
            <button className="pill" aria-pressed={mode === 'table'} onClick={() => pickMode('table')}>Table order</button>
          </div>}

          {tablesOn && mode === 'table' && (
            <div role="group" aria-label="Choose table" className="tables">
              {TABLES.map(t => <button key={t} className="pill" aria-pressed={table === t} onClick={() => { touch(); setTable(t); }}>{t}</button>)}
            </div>
          )}

          {modules.includes('customers') && <CustomerPick value={customer} onPick={c => { touch(); setCustomer(c); }} />}
          {!customer && <label className="lbl">Customer phone (optional)
            <input className="field" inputMode="tel" autoComplete="off" value={phone} onChange={e => { touch(); setPhone(e.target.value); }} onBlur={() => setPhoneTouched(true)} placeholder="024 555 0142"
              aria-invalid={phoneTouched && !phoneOk} aria-describedby="phone-hint" />
            <span id="phone-hint" className={phoneTouched && !phoneOk ? 'err-text' : 'hint'}>{phoneTouched && !phoneRes.ok ? phoneRes.reason : 'SMS receipts are not switched on yet. The number is saved with the sale.'}</span>
          </label>}

          {mode === 'counter' && <>
            <div role="group" aria-label="Payment method" className="seg">
              {METHODS.filter(m => m.id !== 'credit' || canWithGrants(me.role, me.grants, 'doc:write')).map(m => <button key={m.id} className="pill" aria-pressed={method === m.id} onClick={() => { touch(); setMethod(m.id); }}>{m.label}</button>)}
            </div>
            {method === 'credit' ? (
              <p className="hint" style={{ margin: 0 }}>{customer ? `${customer.name} takes the goods now and pays later. An invoice due in 30 days is created, stock is taken off, and the amount joins Customer receivables. Your taxes from Settings are added.` : 'Choose the registered customer above first. Credit sales are only for customers you have saved.'}</p>
            ) : method === 'cash' ? (
              <div className="lbl">
                <label htmlFor="cash-in">Cash received</label>
                <input id="cash-in" className="field mono big-in" inputMode="decimal" autoComplete="off" value={receivedText} onChange={e => { touch(); setReceivedText(e.target.value); }} onKeyDown={onEnter} />
                <div className="chips" role="group" aria-label="Quick cash amounts">
                  <button className="pill" disabled={total <= 0} onClick={() => { touch(); setReceivedText(total.toFixed(2)); }}>Exact</button>
                  {quickCash(total).map(v => <button key={v} className="pill" onClick={() => { touch(); setReceivedText(String(v)); }}>{v}</button>)}
                </div>
                {rec !== null && rec >= total && total > 0 && <span className="okline">Change {fmtGHS(changeDue(total, rec))}</span>}
              </div>
            ) : (
              <label className="lbl">{METHOD_INFO[method as PaymentMethod].ref}
                <input className="field mono" autoComplete="off" value={reference} onChange={e => { touch(); setReference(e.target.value); }} onKeyDown={onEnter} />
                <span className="hint">{method === 'momo' ? 'Confirm the money arrived on your MoMo line first, then enter its ID.' : method === 'card' ? 'Enter the approval code from the card machine.' : method === 'bank' ? 'Confirm the transfer shows in the bank account, then enter its reference.' : 'Enter the cheque number.'}</span>
              </label>
            )}
          </>}

          <div className="paybar">
            <p id="why-blocked" className="hint" style={{ margin: 0 }} aria-live="polite">{block ?? ''}</p>
            <button className="btn" disabled={!!block || busy} aria-describedby="why-blocked" onClick={finish}>{busy ? 'Saving…' : label}</button>
          </div>
        </div>
      </aside>
    </div>
  );
}

/** Search-and-pick a saved customer for this sale. Needs the internet; without it the cashier can still type a phone number. */
function CustomerPick({ value, onPick }: { value: Customer | null; onPick: (c: Customer | null) => void }) {
  const [q, setQ] = useState(''); const [res, setRes] = useState<Customer[]>([]); const [fail, setFail] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); setFail(false); return; }
    const t = setTimeout(() => api.customers(q).then(r => { setRes(r.slice(0, 5)); setFail(false); }).catch(() => setFail(true)), 250); return () => clearTimeout(t);
  }, [q]);
  if (value) return <div className="row card" style={{ padding: 10 }}><span><b>{value.name}</b>{value.phone && <span className="hint"> · {value.phone}</span>}</span><button className="linkbtn" onClick={() => onPick(null)}>Remove</button></div>;
  return (
    <div className="lbl">
      <label htmlFor="cust-q">Customer (optional)</label>
      <input id="cust-q" className="field" autoComplete="off" placeholder="Search saved customers by name or phone" value={q} onChange={e => setQ(e.target.value)} />
      {fail && <span className="hint">Can't search while offline. Type a phone number below instead.</span>}
      {res.length > 0 && <div className="chips" role="listbox" aria-label="Matching customers">{res.map(c => <button key={c.id} role="option" aria-selected={false} className="pill" onClick={() => { onPick(c); setQ(''); setRes([]); }}>{c.name}{c.phone ? ` · ${c.phone.slice(-4)}` : ''}</button>)}</div>}
      {q.trim().length >= 2 && !fail && !res.length && <span className="hint">No saved customer matches. Add them on the Customers tab.</span>}
    </div>
  );
}
