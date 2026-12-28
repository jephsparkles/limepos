import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CURRENCIES, fmtGHS, poCompute, type Module, type Product, type PurchaseOrder, type Session, type Sourcing, type Supplier } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';
import { parseAmount } from '../lib/checkout';
import { variantOf } from '../lib/catalogue';

const LABEL: Record<PurchaseOrder['status'], string> = { ordered: 'Ordered', part_received: 'Part received', received: 'Received', cancelled: 'Cancelled' };
type View = 'orders' | 'suppliers';

export function Purchasing({ me, modules }: { me: Session; modules: Module[] }) {
  const [view, setView] = useState<View>('orders'); const [suppliers, setSuppliers] = useState<Supplier[]>([]); const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading'); const [err, setErr] = useState('');
  const [src, setSrc] = useState<'all' | Sourcing>('all'); const [creating, setCreating] = useState<Sourcing | null>(null); const [open, setOpen] = useState<PurchaseOrder | null>(null); const [editS, setEditS] = useState<Supplier | 'new' | null>(null);
  const load = useCallback(() => Promise.all([api.suppliers(), api.pos()]).then(([s, p]) => { setSuppliers(s); setPos(p); setState('ok'); setErr(''); }).catch(e => { setErr(errText(e)); setState('failed'); }), []);
  useEffect(() => { load(); }, [load]);
  const owing = pos.filter(p => p.status !== 'cancelled').reduce((s, p) => s + p.balance, 0);
  const shown = pos.filter(p => src === 'all' || (p.sourcing ?? 'local') === src);
  const spend = (k: Sourcing) => { const live = pos.filter(p => p.status !== 'cancelled' && (p.sourcing ?? 'local') === k); const total = live.reduce((t, p) => t + p.total, 0); const goods = live.reduce((t, p) => t + p.lines.reduce((x, l) => x + l.lineTotal, 0), 0); return { n: live.length, total, charges: total - goods }; };
  const waiting = pos.filter(p => p.status === 'ordered' || p.status === 'part_received').length;

  if (creating) return <div className="page"><NewPo initial={creating} suppliers={suppliers} onCancel={() => setCreating(null)} onCreated={p => { setCreating(null); load(); setOpen(p); }} /></div>;
  if (open) return <div className="page"><PoView key={open.id} po={open} me={me} warehouse={modules.includes('warehouse')} onBack={() => { setOpen(null); load(); }} onChanged={setOpen} /></div>;
  return (
    <div className="page">
      <div className="row" style={{ flexWrap: 'wrap' }}><h2 className="display" style={{ margin: 0 }}>Purchasing</h2>
        <span style={{ display: 'flex', gap: 8 }}><button className="btn ghost small" onClick={() => { setView('suppliers'); setEditS('new'); }}>Add supplier</button><button className="btn small" disabled={!suppliers.length} onClick={() => setCreating('local')}>Buy locally</button><button className="btn small" disabled={!suppliers.length} onClick={() => setCreating('foreign')}>Import from abroad</button></span></div>
      <div className="seg" role="group" aria-label="Purchasing view">{([['orders', 'Purchase orders'], ['suppliers', 'Suppliers']] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}
      {state === 'loading' && <p className="hint" role="status">Loading…</p>}
      {state === 'ok' && !suppliers.length && view === 'orders' && <div className="empty"><b>Start by adding a supplier.</b> Then you can raise purchase orders, receive the goods into stock, and track what you owe.</div>}
      {view === 'orders' && state === 'ok' && pos.length > 0 && <>
        <p style={{ margin: 0 }}>You owe suppliers <b className="mono">{fmtGHS(owing)}</b>{waiting > 0 && <> · <b>{waiting}</b> order{waiting > 1 ? 's' : ''} waiting for delivery</>}.</p>
        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'flex-start', gap: 8 }}><span className="seg" role="group" aria-label="Where it was bought">{([['all', 'All sources'], ['local', 'Local'], ['foreign', 'Foreign']] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={src === k} onClick={() => setSrc(k)}>{l}</button>)}</span>
          <span className="hint">Local: <b className="mono">{fmtGHS(spend('local').total)}</b> ({spend('local').n} orders) · Foreign: <b className="mono">{fmtGHS(spend('foreign').total)}</b> ({spend('foreign').n} orders{spend('foreign').charges > 0 ? `, of which shipping, duty and charges ${fmtGHS(spend('foreign').charges)}` : ''})</span></div>
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}><table><thead><tr><th>Order</th><th>Supplier</th><th>Source</th><th>Date</th><th>Total</th><th>Owed</th><th>Status</th><th></th></tr></thead><tbody>
          {shown.map(p => <tr key={p.id}><td className="mono"><b>{p.number}</b></td><td>{p.supplierName}</td><td>{p.sourcing === 'foreign' ? <span className="chip warn">Foreign · {p.foreign?.currency}</span> : <span className="chip">Local</span>}</td><td>{new Date(p.createdAt).toLocaleDateString('en-GB')}</td><td className="mono">{fmtGHS(p.total)}</td><td className="mono">{p.status === 'cancelled' ? '—' : fmtGHS(p.balance)}</td><td>{LABEL[p.status]}</td><td><button className="btn ghost small" aria-label={`Open ${p.number}`} onClick={() => setOpen(p)}>Open</button></td></tr>)}</tbody></table></div></>}
      {view === 'orders' && state === 'ok' && suppliers.length > 0 && !pos.length && <div className="empty">No purchase orders yet.</div>}
      {view === 'suppliers' && <>
        {editS && <SupplierForm key={editS === 'new' ? 'new' : editS.id} initial={editS === 'new' ? null : editS} onCancel={() => setEditS(null)} onSaved={() => { setEditS(null); load(); }} />}
        {state === 'ok' && !suppliers.length && !editS && <div className="empty">No suppliers yet.</div>}
        {suppliers.length > 0 && <div className="card" style={{ padding: 0, overflowX: 'auto' }}><table><thead><tr><th>Supplier</th><th>Source</th><th>Contact</th><th>Phone</th><th>Owed</th><th></th></tr></thead><tbody>
          {suppliers.map(s => <tr key={s.id}><td><b>{s.name}</b></td><td>{s.sourcing === 'foreign' ? <span className="chip warn">Foreign</span> : s.sourcing === 'local' ? <span className="chip">Local</span> : '—'}</td><td>{s.contact ?? '—'}</td><td className="mono">{s.phone ?? '—'}</td><td className="mono">{fmtGHS(pos.filter(p => p.supplierId === s.id && p.status !== 'cancelled').reduce((t, p) => t + p.balance, 0))}</td><td><button className="btn ghost small" aria-label={`Edit ${s.name}`} onClick={() => setEditS(s)}>Edit</button></td></tr>)}</tbody></table></div>}</>}
    </div>
  );
}

function SupplierForm({ initial, onCancel, onSaved }: { initial: Supplier | null; onCancel: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: initial?.name ?? '', contact: initial?.contact ?? '', phone: initial?.phone ?? '', email: initial?.email ?? '', address: initial?.address ?? '', notes: initial?.notes ?? '', sourcing: (initial?.sourcing ?? '') as '' | Sourcing }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function save(e: React.FormEvent) { e.preventDefault(); if (busy) return; setBusy(true); setErr(''); try { const body = { ...f, sourcing: f.sourcing || undefined }; initial ? await api.editSupplier(initial.id, body) : await api.addSupplier(body); onSaved(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } }
  return (
    <form className="card formgrid" onSubmit={save} aria-label={initial ? 'Edit supplier' : 'Add supplier'}>
      <label className="lbl">Supplier name<input className="field" required value={f.name} onChange={set('name')} /></label><label className="lbl">Contact person<input className="field" value={f.contact} onChange={set('contact')} /></label>
      <label className="lbl">Phone<input className="field" inputMode="tel" value={f.phone} onChange={set('phone')} /></label><label className="lbl">Email<input className="field" type="email" value={f.email} onChange={set('email')} /></label>
      <label className="lbl">Where they are<select className="field" value={f.sourcing} onChange={set('sourcing')}><option value="">Not set</option><option value="local">Local supplier</option><option value="foreign">Foreign supplier</option></select></label><label className="lbl wide">Address<input className="field" value={f.address} onChange={set('address')} /></label><label className="lbl wide">Notes<input className="field" value={f.notes} onChange={set('notes')} placeholder="payment terms, lead time…" /></label>
      {err && <div className="msg err wide" role="alert">{err}</div>}
      <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || !f.name.trim()}>{busy ? 'Saving…' : 'Save supplier'}</button><button type="button" className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

interface L { key: number; productId?: string; description: string; qty: string; cost: string }
function NewPo({ initial, suppliers, onCancel, onCreated }: { initial: Sourcing; suppliers: Supplier[]; onCancel: () => void; onCreated: (p: PurchaseOrder) => void }) {
  const [sourcing, setSourcing] = useState<Sourcing>(initial); const foreign = sourcing === 'foreign';
  const [currency, setCurrency] = useState<string>('USD'); const [fx, setFx] = useState(''); const [shipRef, setShipRef] = useState(''); const [fFreight, setFFreight] = useState(''); const [duty, setDuty] = useState(''); const [clearing, setClearing] = useState('');
  const n = (t: string) => (t.trim() === '' ? 0 : Number(t)); const okN = (t: string) => Number.isFinite(n(t)) && n(t) >= 0;
  const [products, setProducts] = useState<Product[]>([]); const [sid, setSid] = useState(''); const [lines, setLines] = useState<L[]>([]); const [pq, setPq] = useState(''); const [freight, setFreight] = useState(''); const [date, setDate] = useState(''); const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const key = useRef(1);
  useEffect(() => { api.products().then(setProducts).catch(e => setErr(errText(e))); }, []);
  const found = useMemo(() => { const t = pq.trim().toLowerCase(); return t.length < 2 ? [] : products.filter(p => [p.name, p.sku, p.size, p.finish].some(v => v?.toLowerCase().includes(t))).slice(0, 6); }, [pq, products]);
  const nums = lines.map(l => ({ qty: Number(l.qty), unitCost: Number(l.cost) })); const valid = lines.length > 0 && lines.every((l, i) => l.description.trim() && nums[i].qty > 0 && l.cost !== '' && nums[i].unitCost >= 0);
  const fr = n(freight); const fxN = n(fx); const frOk = okN(freight) && (!foreign || (fxN > 0 && okN(fFreight) && okN(duty) && okN(clearing)));
  const calc = poCompute({ lines: nums.map(x => ({ qty: x.qty > 0 ? x.qty : 0, unitCost: x.unitCost >= 0 ? x.unitCost : 0 })), fxRate: foreign && fxN > 0 ? fxN : undefined, otherCharges: fr, freight: foreign ? n(fFreight) : 0, duty: foreign ? n(duty) : 0, clearing: foreign ? n(clearing) : 0 });
  const upd = (k: number, patch: Partial<L>) => setLines(lines.map(l => l.key === k ? { ...l, ...patch } : l));
  async function go() { if (busy || !sid || !valid || !frOk) return; setBusy(true); setErr(''); try { onCreated(await api.createPo({ supplierId: sid, sourcing, ...(foreign ? { currency, fxRate: fxN, freight: n(fFreight), duty: n(duty), clearing: n(clearing), shipRef: shipRef.trim() || undefined } : {}), otherCharges: fr || undefined, expectedDate: date || undefined, notes: notes.trim() || undefined, lines: lines.map((l, i) => ({ productId: l.productId, description: l.description.trim(), qty: nums[i].qty, unitCost: nums[i].unitCost })) })); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } }
  return (
    <section className="card" aria-label="New purchase order" style={{ display: 'grid', gap: 12 }}>
      <div className="row"><h2 className="display" style={{ margin: 0 }}>{foreign ? 'Import from abroad' : 'Buy locally'}</h2><button className="linkbtn" onClick={onCancel}>Cancel</button></div>
      <div className="lbl" role="group" aria-label="Where are you buying from"><span>Where are you buying from?</span><span className="seg"><button type="button" className="pill" aria-pressed={!foreign} onClick={() => setSourcing('local')}>Local supplier</button><button type="button" className="pill" aria-pressed={foreign} onClick={() => setSourcing('foreign')}>Foreign supplier (import)</button></span></div>
      {foreign && <div className="formgrid"><label className="lbl">Currency you are buying in<select className="field" value={currency} onChange={e => setCurrency(e.target.value)}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select></label><label className="lbl">Exchange rate: 1 {currency} = GHS<input className="field mono" inputMode="decimal" value={fx} onChange={e => setFx(e.target.value)} placeholder="e.g. 15.20" /><span className="hint">Use the rate your bank or forex bureau gave you.</span></label><label className="lbl wide">Shipment reference (bill of lading, container or tracking no.)<input className="field" value={shipRef} onChange={e => setShipRef(e.target.value)} /></label></div>}
      <label className="lbl">Supplier<select className="field" value={sid} onChange={e => { setSid(e.target.value); const sp = suppliers.find(x => x.id === e.target.value)?.sourcing; if (sp) setSourcing(sp); }}><option value="">Choose a supplier</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <div className="lbl"><label htmlFor="pp">Add a product</label><input id="pp" className="field" placeholder="Search by name, SKU, size or finish" value={pq} onChange={e => setPq(e.target.value)} />
        <div className="chips" role="listbox" aria-label="Matching products">{found.map(p => <button key={p.id} role="option" aria-selected={false} className="pill" onClick={() => { setLines([...lines, { key: key.current++, productId: p.id, description: [p.name, variantOf(p)].filter(Boolean).join(' · '), qty: '1', cost: foreign ? '' : String(p.costPrice || '') }]); setPq(''); }}>{p.name} {variantOf(p)}</button>)}</div>
        <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setLines([...lines, { key: key.current++, description: '', qty: '1', cost: '' }])}>+ Add an item that is not in your products</button></div>
      {lines.length > 0 && <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Item</th><th>Qty</th><th>Unit cost{foreign ? ` (${currency})` : ''}</th><th>Amount (GHS)</th>{foreign && <th>Landed cost each (GHS)</th>}<th></th></tr></thead><tbody>
        {lines.map((l, i) => <tr key={l.key}><td><input className="field" aria-label={`Item ${i + 1}`} value={l.description} onChange={e => upd(l.key, { description: e.target.value })} /></td><td><input className="field mono" style={{ width: 90 }} inputMode="decimal" aria-label={`Quantity ${i + 1}`} value={l.qty} onChange={e => upd(l.key, { qty: e.target.value })} /></td>
          <td><input className="field mono" style={{ width: 110 }} inputMode="decimal" aria-label={`Unit cost ${i + 1}`} value={l.cost} onChange={e => upd(l.key, { cost: e.target.value })} /></td><td className="mono">{nums[i].qty > 0 && nums[i].unitCost >= 0 && (!foreign || fxN > 0) ? calc.lines[i].lineTotal.toFixed(2) : '—'}</td>{foreign && <td className="mono">{nums[i].qty > 0 && nums[i].unitCost >= 0 && fxN > 0 ? calc.lines[i].unitLanded.toFixed(2) : '—'}</td>}<td><button className="linkbtn" onClick={() => setLines(lines.filter(x => x.key !== l.key))}>Remove</button></td></tr>)}</tbody></table></div>}
      <div className="formgrid">{foreign && <><label className="lbl">Shipping / freight (GHS)<input className="field mono" inputMode="decimal" value={fFreight} onChange={e => setFFreight(e.target.value)} /></label><label className="lbl">Import duty and taxes (GHS)<input className="field mono" inputMode="decimal" value={duty} onChange={e => setDuty(e.target.value)} /></label><label className="lbl">Clearing and port charges (GHS)<input className="field mono" inputMode="decimal" value={clearing} onChange={e => setClearing(e.target.value)} /></label></>}<label className="lbl">{foreign ? 'Other charges (GHS)' : 'Delivery / other charges (GHS)'}<input className="field mono" inputMode="decimal" value={freight} onChange={e => setFreight(e.target.value)} /></label><label className="lbl">Expected delivery<input className="field" type="date" value={date} onChange={e => setDate(e.target.value)} /></label><label className="lbl wide">Notes<input className="field" value={notes} onChange={e => setNotes(e.target.value)} /></label></div>
      {foreign && valid && frOk && <p className="hint" style={{ margin: 0, textAlign: 'right' }}>Goods {fmtGHS(calc.goods)} + shipping, duty and charges {fmtGHS(calc.charges)}. The charges are spread over the items, so each product's cost price includes them.</p>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><b>Total (GHS)</b><b className="mono" style={{ fontSize: 20 }} aria-live="polite">{fmtGHS(valid && frOk ? calc.total : 0)}</b></div>
      {err && <div className="msg err" role="alert">{err}</div>}
      <div><button className="btn" disabled={busy || !sid || !valid || !frOk} onClick={go}>{busy ? 'Saving…' : 'Create purchase order'}</button>{foreign && !(fxN > 0) && <span className="hint"> Enter the exchange rate.</span>}{(!sid || !valid) && <span className="hint"> {!sid ? 'Choose a supplier.' : 'Add items with a quantity and unit cost.'}</span>}</div>
    </section>
  );
}

function PoView({ po, me, warehouse, onBack, onChanged }: { po: PurchaseOrder; me: Session; warehouse: boolean; onBack: () => void; onChanged: (p: PurchaseOrder) => void }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [receiving, setReceiving] = useState(false); const [paying, setPaying] = useState(false);
  const [qty, setQty] = useState<Record<number, string>>({}); const [loc, setLoc] = useState<'warehouse' | 'showroom'>('warehouse');
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState<'cash' | 'momo' | 'card'>('cash'); const [ref, setRef] = useState(''); const recvRef = useRef(crypto.randomUUID()); const payRef = useRef(crypto.randomUUID());
  const run = async (f: () => Promise<PurchaseOrder>, after?: () => void) => { if (busy) return; setBusy(true); setErr(''); try { onChanged(await f()); after?.(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  const chosen = po.lines.map((l, i) => ({ index: i, qty: Number(qty[i] ?? 0), left: l.qty - l.received })).filter(l => l.qty > 0); const over = chosen.some(l => l.qty > l.left);
  const amt = parseAmount(amount); const payBad = amt === null || amt <= 0 || amt > po.balance || (method !== 'cash' && ref.trim().length < 4);
  const open = po.status === 'ordered' || po.status === 'part_received';
  return (
    <section className="card" aria-label={po.number} style={{ display: 'grid', gap: 12 }}>
      <div className="row" style={{ flexWrap: 'wrap' }}><button className="linkbtn" onClick={onBack}>← All orders</button>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {open && <button className="btn small" onClick={() => { setReceiving(r => !r); setPaying(false); setQty(Object.fromEntries(po.lines.map((l, i) => [i, String(l.qty - l.received)]))); }}>Receive goods</button>}
          {me.role === 'owner' && po.status !== 'cancelled' && po.balance > 0 && <button className="btn ghost small" onClick={() => { setPaying(p => !p); setReceiving(false); setAmount(po.balance.toFixed(2)); }}>Pay supplier</button>}
          {open && !po.receipts.length && !po.payments.length && <button className="btn ghost small" disabled={busy} onClick={() => { if (confirm(`Cancel ${po.number}?`)) run(() => api.cancelPo(po.id)); }}>Cancel order</button>}</span></div>
      <div className="row" style={{ flexWrap: 'wrap' }}><div><h2 className="display" style={{ margin: 0 }}>{po.number}</h2><span className="hint">{po.sourcing === 'foreign' ? `Imported · ${po.foreign?.currency} @ ${po.foreign?.fxRate}${po.foreign?.shipRef ? ` · ref ${po.foreign.shipRef}` : ''} · ` : ''}{po.supplierName} · {new Date(po.createdAt).toLocaleDateString('en-GB')} · by {po.createdByName}{po.expectedDate ? ` · expected ${po.expectedDate}` : ''}</span></div><b style={{ fontSize: 18 }}>{LABEL[po.status]}</b></div>
      {err && <div className="msg err" role="alert">{err}</div>}
      {receiving && <div className="card" style={{ display: 'grid', gap: 8 }} aria-label="Receive goods">
        <b>How many arrived?</b>
        {po.lines.map((l, i) => l.qty - l.received > 0 && <label key={i} className="row line"><span>{l.description}<span className="hint"> · {l.qty - l.received} still to come</span></span><input className="field mono" style={{ width: 90 }} inputMode="decimal" aria-label={`Received quantity for ${l.description}`} value={qty[i] ?? ''} onChange={e => setQty({ ...qty, [i]: e.target.value })} /></label>)}
        {warehouse && <div className="lbl" role="group" aria-label="Where is it going"><span>Put the stock in</span><span className="seg"><button className="pill" aria-pressed={loc === 'warehouse'} onClick={() => setLoc('warehouse')}>Warehouse</button><button className="pill" aria-pressed={loc === 'showroom'} onClick={() => setLoc('showroom')}>Showroom</button></span></div>}
        <p className="hint" style={{ margin: 0 }}>Stock goes up and each product's cost price is re-averaged using the landed cost (price plus shipping, duty and other charges).</p>
        {over && <span className="err-text">You cannot receive more than is still to come.</span>}
        <div className="row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || !chosen.length || over} onClick={() => run(() => api.receivePo(po.id, { clientRef: recvRef.current, lines: chosen.map(c => ({ index: c.index, qty: c.qty })), location: warehouse ? loc : undefined }), () => { recvRef.current = crypto.randomUUID(); setReceiving(false); })}>{busy ? 'Saving…' : 'Confirm received'}</button><button className="btn ghost small" onClick={() => setReceiving(false)}>Cancel</button></div></div>}
      {paying && <form className="card formgrid" aria-label="Pay supplier" onSubmit={e => { e.preventDefault(); if (!payBad) run(() => api.payPo(po.id, { clientRef: payRef.current, amount: amt!, method, reference: method === 'cash' ? undefined : ref.trim() }), () => { payRef.current = crypto.randomUUID(); setPaying(false); setRef(''); }); }}>
        <div className="lbl" role="group" aria-label="Payment method"><span>Paid by</span><span className="seg">{(['cash', 'momo', 'card'] as const).map(m => <button type="button" key={m} className="pill" aria-pressed={method === m} onClick={() => setMethod(m)}>{m === 'momo' ? 'MoMo' : m[0].toUpperCase() + m.slice(1)}</button>)}</span></div>
        <label className="lbl">Amount (owed {fmtGHS(po.balance)})<input className="field mono" inputMode="decimal" value={amount} onChange={e => { payRef.current = crypto.randomUUID(); setAmount(e.target.value); }} /></label>
        {method !== 'cash' && <label className="lbl">{method === 'momo' ? 'MoMo transaction ID' : 'Card or bank reference'}<input className="field mono" value={ref} onChange={e => setRef(e.target.value)} /></label>}
        <div className="wide"><button className="btn small" disabled={busy || payBad}>{busy ? 'Saving…' : 'Record payment'}</button></div></form>}
      <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Item</th><th>Ordered</th><th>Received</th><th>Unit cost{po.foreign ? ` (${po.foreign.currency})` : ''}</th><th>Amount (GHS)</th>{(po.foreign || po.otherCharges > 0) && <th>Landed each (GHS)</th>}</tr></thead><tbody>
        {po.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td className="mono">{l.qty}</td><td className={`mono${l.received < l.qty && po.status !== 'cancelled' ? ' low' : ''}`}>{l.received}</td><td className="mono">{l.unitCost.toFixed(2)}</td><td className="mono">{l.lineTotal.toFixed(2)}</td>{(po.foreign || po.otherCharges > 0) && <td className="mono">{(l.unitLanded ?? l.unitCost).toFixed(2)}</td>}</tr>)}</tbody></table></div>
      <div style={{ justifySelf: 'end', minWidth: 280 }}>{po.foreign && <><div className="row"><span>Goods ({po.foreign.currency} at {po.foreign.fxRate})</span><span className="mono">{fmtGHS(po.lines.reduce((t, l) => t + l.lineTotal, 0))}</span></div>{po.foreign.freight > 0 && <div className="row"><span>Shipping / freight</span><span className="mono">{fmtGHS(po.foreign.freight)}</span></div>}{po.foreign.duty > 0 && <div className="row"><span>Import duty and taxes</span><span className="mono">{fmtGHS(po.foreign.duty)}</span></div>}{po.foreign.clearing > 0 && <div className="row"><span>Clearing and port</span><span className="mono">{fmtGHS(po.foreign.clearing)}</span></div>}</>}{po.otherCharges > 0 && <div className="row"><span>{po.foreign ? 'Other charges' : 'Delivery / other'}</span><span className="mono">{fmtGHS(po.otherCharges)}</span></div>}<div className="row"><b>Total</b><b className="mono">{fmtGHS(po.total)}</b></div><div className="row"><span>Paid</span><span className="mono">{fmtGHS(po.paid)}</span></div><div className="row"><b>Still owed</b><b className="mono" style={{ fontSize: 20 }}>{fmtGHS(po.balance)}</b></div></div>
      {po.receipts.length > 0 && <div><h3 className="display" style={{ margin: '0 0 4px' }}>Deliveries received</h3>{po.receipts.map(r => <div className="row line" key={r.id}><span>{new Date(r.at).toLocaleDateString('en-GB')} · {r.lines.map(l => `${l.qty}× ${po.lines[l.index].description}`).join(', ')} · into {r.location} · {r.byName}</span></div>)}</div>}
      {po.payments.length > 0 && <div><h3 className="display" style={{ margin: '0 0 4px' }}>Payments to supplier</h3>{po.payments.map(p => <div className="row line" key={p.id}><span>{new Date(p.at).toLocaleDateString('en-GB')} · {p.method}{p.reference ? ` · ${p.reference}` : ''} · {p.byName}</span><span className="mono">{fmtGHS(p.amount)}</span></div>)}</div>}
      {po.notes && <p style={{ margin: 0 }}><b>Notes:</b> {po.notes}</p>}
    </section>
  );
}
