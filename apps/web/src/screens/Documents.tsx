import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CURRENCIES, computeTotals, fmtGHS, isOverdue, lineTotal, type Business, type Customer, type Doc, type DocKind, type Product, type Session } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';
import { parseAmount } from '../lib/checkout';
import { printDoc } from '../lib/printDoc';
import { docFileName, docPdf, emailDoc, saveBlob } from '../lib/docPdf';
import { whatsappLink } from '../lib/share';
import { variantOf } from '../lib/catalogue';

type Row = Awaited<ReturnType<typeof api.docs>>[number];
const STATUS: Record<string, string> = { open: 'Open', accepted: 'Invoiced', void: 'Cancelled', unpaid: 'Unpaid', part_paid: 'Part paid', paid: 'Paid', credited: 'Credited' };
const today = () => new Date().toISOString().slice(0, 10);

export function Documents({ me, biz, onSchedule }: { me: Session; biz: Business; onSchedule?: (d: Doc) => void }) {
  const [kind, setKind] = useState<DocKind>('invoice'); const [rows, setRows] = useState<Row[]>([]); const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading'); const [err, setErr] = useState('');
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'overdue'>('all'); const [creating, setCreating] = useState<DocKind | null>(null); const [open, setOpen] = useState<Doc | null>(null);
  const load = useCallback(() => api.docs(`?kind=${kind}`).then(r => { setRows(r); setState('ok'); setErr(''); }).catch(e => { setErr(errText(e)); setState('failed'); }), [kind]);
  useEffect(() => { setState('loading'); load(); }, [load]);
  const show = (id: string) => api.doc(id).then(d => { setOpen(d); setCreating(null); }).catch(e => setErr(errText(e)));
  const owed = rows.filter(r => r.kind === 'invoice' && r.status !== 'void').reduce((s, r) => s + r.balance, 0);
  const overdue = rows.filter(r => isOverdue(r, today())); const shownRows = kind === 'invoice' ? rows.filter(r => filter === 'all' || (filter === 'unpaid' ? r.balance > 0 && r.status !== 'void' : isOverdue(r, today()))) : rows;

  if (creating) return <div className="page"><NewDoc kind={creating} biz={biz} onCancel={() => setCreating(null)} onCreated={d => { setCreating(null); setKind(d.kind); load(); setOpen(d); }} /></div>;
  if (open) return <div className="page"><DocView key={open.id} doc={open} biz={biz} me={me} onSchedule={onSchedule} onBack={() => { setKind(open.kind); setOpen(null); }} onChanged={d => { setOpen(d); }} onOpen={show} /></div>;
  return (
    <div className="page">
      <div className="row" style={{ flexWrap: 'wrap' }}><h2 className="display" style={{ margin: 0 }}>Quotes &amp; invoices</h2>
        <span style={{ display: 'flex', gap: 8 }}><button className="btn ghost small" onClick={() => setCreating('quote')}>New quote</button><button className="btn small" onClick={() => setCreating('invoice')}>New invoice</button></span></div>
      <div className="seg" role="group" aria-label="Document type">{(['invoice', 'quote'] as const).map(k => <button key={k} className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'invoice' ? 'Invoices' : 'Quotes'}</button>)}</div>
      {kind === 'invoice' && state === 'ok' && rows.length > 0 && <>
        <p style={{ margin: 0 }}>Customer receivables <b className="mono">{fmtGHS(owed)}</b> across unpaid invoices{overdue.length > 0 && <>, <b className="low">{overdue.length} overdue</b></>}.</p>
        <div className="seg" role="group" aria-label="Filter invoices">{([['all', 'All'], ['unpaid', 'Unpaid'], ['overdue', `Overdue${overdue.length ? ` (${overdue.length})` : ''}`]] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div></>}
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}
      {state === 'loading' && <p className="hint" role="status">Loading…</p>}
      {state === 'ok' && !rows.length && <div className="empty">No {kind}s yet. {kind === 'invoice' ? 'Create one, or accept a quote to turn it into an invoice.' : 'A quote lets a customer see the price before they commit. No stock is taken until it becomes an invoice.'}</div>}
      {shownRows.length === 0 && rows.length > 0 && <div className="empty">Nothing here. {filter === 'overdue' ? 'No invoices are past their due date.' : 'Every invoice is paid.'}</div>}
      {shownRows.length > 0 && <div className="card" style={{ padding: 0, overflowX: 'auto' }}><table><thead><tr><th>Number</th><th>Customer</th><th>Date</th><th>Total</th>{kind === 'invoice' && <th>Balance</th>}<th>Status</th><th></th></tr></thead><tbody>
        {shownRows.map(r => <tr key={r.id}><td className="mono"><b>{r.number}</b></td><td>{r.customerName}</td><td>{new Date(r.issuedAt).toLocaleDateString('en-GB')}</td><td className="mono">{fmtGHS(r.total)}</td>{kind === 'invoice' && <td className="mono">{r.status === 'void' ? '—' : fmtGHS(r.balance)}</td>}
          <td><span className={r.status === 'unpaid' || r.status === 'part_paid' ? 'low' : ''}>{STATUS[r.status]}{isOverdue(r, today()) ? ' · overdue' : ''}</span></td><td><button className="btn ghost small" aria-label={`Open ${r.number}`} onClick={() => show(r.id)}>Open</button></td></tr>)}
      </tbody></table></div>}
    </div>
  );
}

interface L { key: number; productId?: string; description: string; qty: string; price: string }
function NewDoc({ kind, biz, onCancel, onCreated }: { kind: DocKind; biz: Business; onCancel: () => void; onCreated: (d: Doc) => void }) {
  const [products, setProducts] = useState<Product[]>([]); const [customers, setCustomers] = useState<Customer[]>([]); const [customer, setCustomer] = useState<Customer | null>(null); const [cq, setCq] = useState('');
  const [cur, setCur] = useState(''); const [rate, setRate] = useState(''); const [delivery, setDelivery] = useState(''); const rateN = Number(rate); const fxOk = !cur || rateN > 0; const money = (n: number) => cur ? `${cur} ${n.toFixed(2)}` : fmtGHS(n);
  const [lines, setLines] = useState<L[]>([]); const [pq, setPq] = useState(''); const [notes, setNotes] = useState(''); const [date, setDate] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const key = useRef(1);
  useEffect(() => { api.products().then(setProducts).catch(e => setErr(errText(e))); }, []);
  useEffect(() => { const t = setTimeout(() => api.customers(cq).then(setCustomers).catch(() => setCustomers([])), 200); return () => clearTimeout(t); }, [cq]);
  const found = useMemo(() => { const t = pq.trim().toLowerCase(); return t.length < 2 ? [] : products.filter(p => [p.name, p.sku, p.size, p.finish, p.group].some(v => v?.toLowerCase().includes(t))).slice(0, 6); }, [pq, products]);
  const nums = lines.map(l => ({ qty: Number(l.qty), unitPrice: Number(l.price) })); const valid = lines.length > 0 && lines.every((l, i) => l.description.trim() && nums[i].qty > 0 && l.price !== '' && nums[i].unitPrice >= 0);
  const totals = computeTotals(valid ? nums : nums.map(n => ({ qty: n.qty > 0 ? n.qty : 0, unitPrice: n.unitPrice >= 0 ? n.unitPrice : 0 })), biz.taxes ?? []);
  const upd = (k: number, patch: Partial<L>) => setLines(lines.map(l => l.key === k ? { ...l, ...patch } : l));
  const add = (p: Product) => { setLines([...lines, { key: key.current++, productId: p.id, description: [p.name, variantOf(p)].filter(Boolean).join(' · '), qty: '1', price: cur && rateN > 0 ? String(Math.round(p.price / rateN * 100) / 100) : String(p.price) }]); setPq(''); };
  async function go() {
    if (busy || !customer || !valid || !fxOk) return; setBusy(true); setErr('');
    try { onCreated(await api.createDoc({ kind, customerId: customer.id, notes: notes.trim() || undefined, deliveryAddress: delivery.trim() || undefined, ...(cur ? { currency: cur, fxRate: rateN } : {}), ...(kind === 'quote' ? { validUntil: date || undefined } : { dueAt: date || undefined }), lines: lines.map((l, i) => ({ productId: l.productId, description: l.description.trim(), qty: nums[i].qty, unitPrice: nums[i].unitPrice })) })); }
    catch (e) { setErr(errText(e, id => products.find(p => p.id === id)?.name ?? 'an item')); } finally { setBusy(false); }
  }
  return (
    <section className="card" aria-label={`New ${kind}`} style={{ display: 'grid', gap: 14 }}>
      <div className="row"><h2 className="display" style={{ margin: 0 }}>New {kind}</h2><button className="linkbtn" onClick={onCancel}>Cancel</button></div>
      {customer ? <div className="row card" style={{ padding: 10 }}><span><b>{customer.name}</b>{customer.phone && <span className="hint"> · {customer.phone}</span>}</span><button className="linkbtn" onClick={() => setCustomer(null)}>Change</button></div> : (
        <div className="lbl"><label htmlFor="dc">Customer</label><input id="dc" className="field" placeholder="Search customers" value={cq} onChange={e => setCq(e.target.value)} />
          <div className="chips" role="listbox" aria-label="Customers">{customers.slice(0, 6).map(c => <button key={c.id} role="option" aria-selected={false} className="pill" onClick={() => setCustomer(c)}>{c.name}</button>)}</div>
          {!customers.length && <span className="hint">No customer found. Add them on the Customers page first.</span>}</div>)}
      <div className="lbl"><label htmlFor="dp">Add a product</label><input id="dp" className="field" placeholder="Search by name, SKU, size or finish" value={pq} onChange={e => setPq(e.target.value)} />
        <div className="chips" role="listbox" aria-label="Matching products">{found.map(p => <button key={p.id} role="option" aria-selected={false} className="pill" onClick={() => add(p)}>{p.name} {variantOf(p)}</button>)}</div>
        <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setLines([...lines, { key: key.current++, description: '', qty: '1', price: '' }])}>+ Add a custom line (delivery, installation…)</button></div>
      {lines.length > 0 && <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Description</th><th>Qty</th><th>Price{cur ? ` (${cur})` : ''}</th><th>Amount</th><th></th></tr></thead><tbody>
        {lines.map((l, i) => <tr key={l.key}><td><input className="field" aria-label={`Description ${i + 1}`} value={l.description} onChange={e => upd(l.key, { description: e.target.value })} /></td>
          <td><input className="field mono" style={{ width: 80 }} inputMode="decimal" aria-label={`Quantity ${i + 1}`} value={l.qty} onChange={e => upd(l.key, { qty: e.target.value })} /></td>
          <td><input className="field mono" style={{ width: 110 }} inputMode="decimal" aria-label={`Price ${i + 1}`} value={l.price} onChange={e => upd(l.key, { price: e.target.value })} /></td>
          <td className="mono">{nums[i].qty > 0 && nums[i].unitPrice >= 0 ? lineTotal(nums[i].qty, nums[i].unitPrice).toFixed(2) : '—'}</td><td><button className="linkbtn" onClick={() => setLines(lines.filter(x => x.key !== l.key))}>Remove</button></td></tr>)}
      </tbody></table></div>}
      <div className="formgrid"><label className="lbl">Price in<select className="field" value={cur} onChange={e => setCur(e.target.value)}><option value="">Ghana cedis (GHS)</option>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select></label>{cur && <label className="lbl">Exchange rate: 1 {cur} = GHS<input className="field mono" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} placeholder="e.g. 12.50" /></label>}<label className="lbl wide">Deliver to (optional)<input className="field" value={delivery} onChange={e => setDelivery(e.target.value)} placeholder="Delivery location" /></label></div>
      <div className="formgrid"><label className="lbl">{kind === 'quote' ? 'Valid until' : 'Payment due by'}<input className="field" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="lbl wide">Notes (shown on the {kind})<input className="field" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Delivery within 3 days of deposit" /></label></div>
      <div style={{ justifySelf: 'end', minWidth: 260 }} aria-live="polite"><div className="row"><span>Subtotal</span><span className="mono">{money(totals.subtotal)}</span></div>
        {totals.taxes.map(t => <div className="row" key={t.name}><span>{t.name} {t.rate}%</span><span className="mono">{money(t.amount)}</span></div>)}<div className="row"><b>Total{cur ? ` (${cur})` : ''}</b><b className="mono" style={{ fontSize: 20 }}>{cur ? `${cur} ${totals.total.toFixed(2)}` : fmtGHS(totals.total)}</b></div>{cur && rateN > 0 && <div className="row"><span>Amount due in cedis</span><b className="mono">{fmtGHS(Math.round(totals.total * rateN * 100) / 100)}</b></div>}</div>
      {kind === 'invoice' && <p className="hint" style={{ margin: 0 }}>Issuing an invoice takes the items out of showroom stock.</p>}
      {err && <div className="msg err" role="alert">{err}</div>}
      <div><button className="btn" disabled={busy || !customer || !valid || !fxOk} onClick={go}>{busy ? 'Saving…' : `Create ${kind}`}</button>{(!customer || !valid) && <span className="hint"> {!customer ? 'Choose a customer.' : 'Add at least one line with a description, quantity and price.'}</span>}</div>
    </section>
  );
}

function DocView({ doc, biz, me, onSchedule, onBack, onChanged, onOpen }: { doc: Doc; biz: Business; me: Session; onSchedule?: (d: Doc) => void; onBack: () => void; onChanged: (d: Doc) => void; onOpen: (id: string) => void }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [paying, setPaying] = useState(false); const [returning, setReturning] = useState(false); const [refunding, setRefunding] = useState(false);
  const mgr = me.role === 'owner' || me.role === 'manager';
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState<'cash' | 'momo' | 'card'>('cash'); const [ref, setRef] = useState(''); const attempt = useRef(crypto.randomUUID());
  const run = async (f: () => Promise<Doc>, after?: (d: Doc) => void) => { if (busy) return; setBusy(true); setErr(''); try { const d = await f(); after ? after(d) : onChanged(d); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  const amt = parseAmount(amount); const payBad = amt === null || amt <= 0 || amt > doc.balance || (method !== 'cash' && ref.trim().length < 4);
  const canVoid = (me.role === 'owner' || me.role === 'manager') && doc.status !== 'void' && !doc.payments.length && doc.status !== 'accepted';
  return (
    <section className="card" aria-label={doc.number} style={{ display: 'grid', gap: 12 }}>
      <div className="row" style={{ flexWrap: 'wrap' }}><button className="linkbtn" onClick={onBack}>← All {doc.kind}s</button>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn small" disabled={busy} onClick={() => run(async () => { saveBlob(await docPdf(doc, biz), docFileName(doc, biz)); return doc; }, () => {})}>Download PDF</button>
          <button className="btn ghost small" disabled={busy} onClick={() => run(async () => { await emailDoc(doc, biz, doc.customerEmail); return doc; }, () => {})}>Email</button>
          <button className="btn ghost small" onClick={() => { if (!printDoc(doc, biz)) setErr('Your browser blocked the print window. Allow pop-ups for this site, then try again.'); }}>Print</button>
          {doc.kind === 'quote' && doc.status === 'open' && <button className="btn small" disabled={busy} onClick={() => run(() => api.convertDoc(doc.id), d => onOpen(d.id))}>Accept → make invoice</button>}
          {doc.kind === 'invoice' && doc.balance > 0 && doc.status !== 'void' && <button className="btn small" onClick={() => { setPaying(p => !p); setAmount(doc.balance.toFixed(2)); }}>Record payment</button>}
          <a className="btn ghost small" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={whatsappLink(doc, biz)} target="_blank" rel="noreferrer">Share on WhatsApp</a>
          {onSchedule && doc.kind === 'invoice' && doc.status !== 'void' && doc.status !== 'credited' && <button className="btn ghost small" onClick={() => onSchedule(doc)}>Schedule delivery / installation</button>}
          {mgr && doc.kind === 'invoice' && doc.status !== 'void' && doc.status !== 'credited' && <button className="btn ghost small" onClick={() => setReturning(r => !r)}>Return / credit note</button>}
          {mgr && (doc.refundable ?? 0) > 0 && <button className="btn small" onClick={() => setRefunding(r => !r)}>Refund {fmtGHS(doc.refundable!)}</button>}
          {canVoid && <button className="btn ghost small" disabled={busy} onClick={() => { if (confirm(`Cancel ${doc.number}?${doc.kind === 'invoice' ? ' Its stock goes back on the shelf.' : ''}`)) run(() => api.voidDoc(doc.id)); }}>Cancel {doc.kind}</button>}
        </span></div>
      <div className="row" style={{ flexWrap: 'wrap' }}><div><h2 className="display" style={{ margin: 0 }}>{doc.number}</h2><span className="hint">{doc.customerName} · {new Date(doc.issuedAt).toLocaleDateString('en-GB')} · by {doc.createdByName}</span></div><b className={doc.status === 'unpaid' || doc.status === 'part_paid' ? 'low' : ''} style={{ fontSize: 18 }}>{STATUS[doc.status]}</b></div>
      {doc.invoiceId && <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => onOpen(doc.invoiceId!)}>View the invoice made from this quote</button>}
      {doc.quoteId && <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => onOpen(doc.quoteId!)}>View the original quote</button>}
      {err && <div className="msg err" role="alert">{err}</div>}
      {(doc.refundable ?? 0) > 0 && <div className="msg note" role="status">The customer has paid {fmtGHS(doc.refundable!)} more than they now owe after the credit note. Refund it, or leave it as credit with you.</div>}
      {returning && <ReturnForm doc={doc} onCancel={() => setReturning(false)} onDone={d => { setReturning(false); onChanged(d); }} />}
      {refunding && <RefundForm doc={doc} onCancel={() => setRefunding(false)} onDone={d => { setRefunding(false); onChanged(d); }} />}
      {paying && <form className="card formgrid" aria-label="Record payment" onSubmit={e => { e.preventDefault(); if (!payBad) run(() => api.payDoc(doc.id, { amount: amt!, method, reference: method === 'cash' ? undefined : ref.trim(), clientRef: attempt.current }), d => { attempt.current = crypto.randomUUID(); setPaying(false); setRef(''); onChanged(d); }); }}>
        <div className="lbl" role="group" aria-label="Payment method"><span>Method</span><span className="seg">{(['cash', 'momo', 'card'] as const).map(m => <button type="button" key={m} className="pill" aria-pressed={method === m} onClick={() => setMethod(m)}>{m === 'momo' ? 'MoMo' : m[0].toUpperCase() + m.slice(1)}</button>)}</span></div>
        <label className="lbl">Amount (balance {fmtGHS(doc.balance)})<input className="field mono" inputMode="decimal" value={amount} onChange={e => { attempt.current = crypto.randomUUID(); setAmount(e.target.value); }} /></label>
        {method !== 'cash' && <label className="lbl">{method === 'momo' ? 'MoMo transaction ID' : 'Card approval code'}<input className="field mono" value={ref} onChange={e => setRef(e.target.value)} /></label>}
        {amount && payBad && <span className="err-text wide">{amt === null || amt <= 0 ? 'Enter an amount like 400 or 400.50.' : amt > doc.balance ? `That is more than the balance (${fmtGHS(doc.balance)}).` : 'Enter the reference (at least 4 characters).'}</span>}
        <div className="wide"><button className="btn small" disabled={busy || payBad}>{busy ? 'Saving…' : 'Save payment'}</button></div></form>}
      <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Description</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>
        {doc.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td className="mono">{l.qty}{l.unit && l.unit !== 'each' ? ` ${l.unit}` : ''}</td><td className="mono">{l.unitPrice.toFixed(2)}</td><td className="mono">{l.lineTotal.toFixed(2)}</td></tr>)}</tbody></table></div>
      <div style={{ justifySelf: 'end', minWidth: 280 }}><div className="row"><span>Subtotal</span><span className="mono">{fmtGHS(doc.subtotal)}</span></div>{doc.taxes.map(t => <div className="row" key={t.name}><span>{t.name} {t.rate}%</span><span className="mono">{fmtGHS(t.amount)}</span></div>)}
        <div className="row"><b>Total</b><b className="mono">{fmtGHS(doc.total)}</b></div>{doc.kind === 'invoice' && <><div className="row"><span>Paid</span><span className="mono">{fmtGHS(doc.paid)}</span></div><div className="row"><b>Balance due</b><b className="mono" style={{ fontSize: 20 }}>{fmtGHS(doc.balance)}</b></div></>}</div>
      {(doc.credits?.length ?? 0) > 0 && <div><h3 className="display" style={{ margin: '0 0 4px' }}>Credit notes (returns)</h3>{doc.credits!.map(c => <div className="row line" key={c.id}><span><b>{c.number}</b> · {c.lines.map(l => `${l.qty}× ${l.description}`).join(', ')}{c.reason ? ` · ${c.reason}` : ''}{!c.restock ? ' · not restocked' : ''}</span><span className="mono">−{fmtGHS(c.amount)}</span></div>)}</div>}
      {(doc.refunds?.length ?? 0) > 0 && <div><h3 className="display" style={{ margin: '0 0 4px' }}>Refunds</h3>{doc.refunds!.map(p => <div className="row line" key={p.id}><span>{new Date(p.at).toLocaleDateString('en-GB')} · {p.method}{p.reference ? ` · ${p.reference}` : ''} · {p.byName}</span><span className="mono">−{fmtGHS(p.amount)}</span></div>)}</div>}
      {doc.payments.length > 0 && <div><h3 className="display" style={{ margin: '0 0 4px' }}>Payments</h3>{doc.payments.map(p => <div className="row line" key={p.id}><span>{new Date(p.at).toLocaleDateString('en-GB')} · {p.method}{p.reference ? ` · ${p.reference}` : ''} · {p.byName}</span><span className="mono">{fmtGHS(p.amount)}</span></div>)}</div>}
      {doc.notes && <p style={{ margin: 0 }}><b>Notes:</b> {doc.notes}</p>}
    </section>
  );
}

function ReturnForm({ doc, onCancel, onDone }: { doc: Doc; onCancel: () => void; onDone: (d: Doc) => void }) {
  const done = (i: number) => (doc.credits ?? []).flatMap(c => c.lines).filter(l => l.index === i).reduce((t, l) => t + l.qty, 0);
  const [qty, setQty] = useState<Record<number, string>>({}); const [restock, setRestock] = useState(true); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const chosen = doc.lines.map((l, i) => ({ index: i, qty: Number(qty[i] ?? 0), left: l.qty - done(i), unitPrice: l.unitPrice })).filter(l => l.qty > 0);
  const over = chosen.some(l => l.qty > l.left); const t = computeTotals(chosen, doc.taxes.map(x => ({ name: x.name, rate: x.rate })));
  async function go() { if (busy || !chosen.length || over) return; setBusy(true); setErr(''); try { onDone(await api.creditDoc(doc.id, { lines: chosen.map(l => ({ index: l.index, qty: l.qty })), restock, reason: reason.trim() || undefined })); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } }
  return (
    <section className="card" aria-label="Return items" style={{ display: 'grid', gap: 10 }}>
      <h3 className="display" style={{ margin: 0 }}>Return items (credit note)</h3>
      {doc.lines.map((l, i) => { const left = l.qty - done(i); return <label key={i} className="row line"><span>{l.description}<span className="hint"> · {left} of {l.qty} can still be returned</span></span>
        <input className="field mono" style={{ width: 90 }} inputMode="decimal" aria-label={`Return quantity for ${l.description}`} disabled={left <= 0} value={qty[i] ?? ''} onChange={e => setQty({ ...qty, [i]: e.target.value })} placeholder="0" /></label>; })}
      <div className="lbl" role="group" aria-label="Condition of goods"><span>Are the goods fit to resell?</span><span className="seg"><button className="pill" aria-pressed={restock} onClick={() => setRestock(true)}>Yes, put back in showroom stock</button><button className="pill" aria-pressed={!restock} onClick={() => setRestock(false)}>No, damaged (do not restock)</button></span></div>
      <label className="lbl">Reason<input className="field" value={reason} onChange={e => setReason(e.target.value)} placeholder="wrong shade, damaged on delivery…" /></label>
      {chosen.length > 0 && <p style={{ margin: 0 }}>Credit: <b className="mono">{fmtGHS(t.total)}</b>{t.taxes.length ? ' (including tax)' : ''}</p>}
      {over && <span className="err-text">You cannot return more than was sold.</span>}
      {err && <div className="msg err" role="alert">{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || !chosen.length || over} onClick={go}>{busy ? 'Saving…' : 'Create credit note'}</button><button className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </section>
  );
}

function RefundForm({ doc, onCancel, onDone }: { doc: Doc; onCancel: () => void; onDone: (d: Doc) => void }) {
  const max = doc.refundable ?? 0; const [amount, setAmount] = useState(max.toFixed(2)); const [method, setMethod] = useState<'cash' | 'momo' | 'card'>('cash'); const [ref, setRef] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const attempt = useRef(crypto.randomUUID());
  const amt = parseAmount(amount); const bad = amt === null || amt <= 0 || amt > max || (method !== 'cash' && ref.trim().length < 4);
  async function go(e: React.FormEvent) { e.preventDefault(); if (busy || bad) return; setBusy(true); setErr(''); try { onDone(await api.refundDoc(doc.id, { amount: amt!, method, reference: method === 'cash' ? undefined : ref.trim(), clientRef: attempt.current })); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } }
  return (
    <form className="card formgrid" onSubmit={go} aria-label="Refund customer">
      <div className="lbl" role="group" aria-label="Refund method"><span>Paid back by</span><span className="seg">{(['cash', 'momo', 'card'] as const).map(m => <button type="button" key={m} className="pill" aria-pressed={method === m} onClick={() => setMethod(m)}>{m === 'momo' ? 'MoMo' : m[0].toUpperCase() + m.slice(1)}</button>)}</span></div>
      <label className="lbl">Amount (up to {fmtGHS(max)})<input className="field mono" inputMode="decimal" value={amount} onChange={e => { attempt.current = crypto.randomUUID(); setAmount(e.target.value); }} /></label>
      {method !== 'cash' && <label className="lbl">{method === 'momo' ? 'MoMo transaction ID of the refund' : 'Card refund reference'}<input className="field mono" value={ref} onChange={e => setRef(e.target.value)} /></label>}
      {err && <div className="msg err wide" role="alert">{err}</div>}
      <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || bad}>{busy ? 'Saving…' : 'Record refund'}</button><button type="button" className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
