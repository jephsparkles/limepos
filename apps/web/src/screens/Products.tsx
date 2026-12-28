import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IMPORT_HEADERS, MAX_IMPORT_ROWS, PRODUCT_TEMPLATE_CSV, UNITS, csvToObjects, fmtGHS, planImport, pricePerM2, toCsv, type ImportPlan, type Module, type Product } from '@limepos/shared';
import { api, type ProductInput } from '../lib/api';
import { errText } from '../lib/errors';
import { variantOf } from '../lib/catalogue';
import { shrinkPhoto } from '../lib/brand';

const num = (s: string) => (s.trim() === '' ? undefined : Number(s));
const download = (name: string, text: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

export function Products({ modules }: { modules: Module[] }) {
  const warehouse = modules.includes('warehouse');
  const [list, setList] = useState<Product[]>([]); const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading'); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [q, setQ] = useState(''); const [edit, setEdit] = useState<Product | 'new' | null>(null); const [move, setMove] = useState<Product | null>(null); const [importing, setImporting] = useState(false);
  const load = useCallback(() => api.products().then(p => { setList(p); setState('ok'); }).catch(e => { setErr(errText(e)); setState('failed'); }), []);
  useEffect(() => { load(); }, [load]);
  const shown = useMemo(() => { const t = q.trim().toLowerCase(); return list.filter(p => !t || [p.name, p.sku, p.group, p.size, p.finish, p.category].some(v => v?.toLowerCase().includes(t))).sort((a, b) => a.name.localeCompare(b.name) || (a.sku ?? '').localeCompare(b.sku ?? '')); }, [list, q]);
  const exportAll = () => download('limepos-products.csv', toCsv([[...IMPORT_HEADERS], ...list.map(p => IMPORT_HEADERS.map(h => rowValue(p, h)))]));

  return (
    <div className="page">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <h2 className="display" style={{ margin: 0 }}>Products</h2>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn ghost small" onClick={() => { setImporting(true); setEdit(null); }}>Bulk import (CSV)</button>
          <button className="btn small" onClick={() => { setEdit('new'); setImporting(false); }}>Add product</button>
        </span>
      </div>
      {ok && <div className="msg ok" role="status">{ok}</div>}
      {err && <div className="msg err" role="alert">{err} {state === 'failed' && <button className="pill" onClick={() => { setErr(''); load(); }}>Try again</button>}</div>}
      {importing && <ImportPanel existing={list} onClose={() => setImporting(false)} onDone={m => { setImporting(false); setOk(m); load(); }} />}
      {edit && <ProductForm key={edit === 'new' ? 'new' : edit.id} initial={edit === 'new' ? null : edit} warehouse={warehouse} onCancel={() => setEdit(null)} onSaved={() => { setEdit(null); setOk('Product saved.'); load(); }} />}
      {move && <TransferForm p={move} onCancel={() => setMove(null)} onDone={m => { setMove(null); setOk(m); load(); }} />}
      <input className="field" aria-label="Search products" placeholder="Search by name, SKU, size, finish or category" value={q} onChange={e => setQ(e.target.value)} />
      {state === 'loading' && <p className="hint" role="status">Loading…</p>}
      {state === 'ok' && !list.length && <div className="empty"><b>No products yet.</b> Add one by hand, or use Bulk import to load your whole catalogue from a spreadsheet.</div>}
      {list.length > 0 && <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table><thead><tr><th>SKU</th><th>Product</th><th>Unit</th><th>Price</th><th>Source</th><th>{warehouse ? 'Showroom' : 'Stock'}</th>{warehouse && <th>Warehouse</th>}<th></th></tr></thead><tbody>
          {shown.map(p => { const low = p.trackStock && p.stock <= p.lowStockAt; return (
            <tr key={p.id}><td className="mono">{p.sku ?? '—'}</td>
              <td><b>{p.name}</b>{variantOf(p) && <div className="hint">{variantOf(p)}</div>}{!p.available && <div className="low">Hidden from till</div>}</td>
              <td>{p.unit ?? 'each'}{p.m2PerBox ? <div className="hint">{p.m2PerBox} m²/box</div> : null}</td>
              <td className="mono">{fmtGHS(p.price)}{p.m2PerBox && <div className="hint">{fmtGHS(pricePerM2(p.price, p.m2PerBox) ?? 0)}/m²</div>}</td><td>{p.sourcing === 'foreign' ? <span className="chip warn">Foreign</span> : p.sourcing === 'local' ? <span className="chip">Local</span> : <span className="hint">—</span>}</td>
              <td className={low ? 'low mono' : 'mono'}>{p.trackStock ? p.stock : '—'}{low && ' ⚠'}</td>
              {warehouse && <td className="mono">{p.trackStock ? p.warehouseStock ?? 0 : '—'}</td>}
              <td><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button className="btn ghost small" aria-label={`Edit ${p.name} ${p.sku ?? ''}`} onClick={() => { setEdit(p); setImporting(false); }}>Edit</button>{warehouse && p.trackStock && <button className="btn ghost small" aria-label={`Move stock for ${p.name} ${p.sku ?? ''}`} onClick={() => setMove(p)}>Move stock</button>}</span></td></tr>); })}
        </tbody></table>{!shown.length && <p className="hint" style={{ padding: 12 }}>No products match "{q}".</p>}
      </div>}
      {list.length > 0 && <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={exportAll}>Download all products as CSV (edit in Excel, then re-import)</button>}
    </div>
  );
}

function rowValue(p: Product, h: (typeof IMPORT_HEADERS)[number]): string {
  switch (h) {
    case 'm2_per_box': return p.m2PerBox?.toString() ?? ''; case 'cost_price': return String(p.costPrice); case 'warehouse_stock': return String(p.warehouseStock ?? 0);
    case 'low_stock_at': return String(p.lowStockAt); case 'track_stock': return p.trackStock ? 'yes' : 'no'; case 'available': return p.available ? 'yes' : 'no';
    case 'unit': return p.unit ?? 'each'; default: return String((p as unknown as Record<string, unknown>)[h] ?? '');
  }
}

function ProductForm({ initial, warehouse, onCancel, onSaved }: { initial: Product | null; warehouse: boolean; onCancel: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: initial?.name ?? '', sku: initial?.sku ?? '', category: initial?.category ?? '', group: initial?.group ?? '', size: initial?.size ?? '', finish: initial?.finish ?? '', unit: initial?.unit ?? 'each', m2PerBox: initial?.m2PerBox?.toString() ?? '', price: initial?.price.toString() ?? '', costPrice: initial?.costPrice.toString() ?? '', trackStock: initial?.trackStock ?? true, stock: initial?.stock.toString() ?? '0', warehouseStock: (initial?.warehouseStock ?? 0).toString(), lowStockAt: (initial?.lowStockAt ?? 5).toString(), available: initial?.available ?? true, reason: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [image, setImage] = useState(initial?.image ?? '');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const price = Number(f.price); const bad = !f.name.trim() || !f.category.trim() || f.price === '' || !(price >= 0) || (f.unit !== 'box' && f.m2PerBox !== '');
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy || bad) return; setBusy(true); setErr('');
    const body: ProductInput = { name: f.name.trim(), category: f.category.trim(), sku: f.sku.trim() || undefined, group: f.group.trim() || undefined, size: f.size.trim() || undefined, finish: f.finish.trim() || undefined, unit: f.unit as Product['unit'], m2PerBox: num(f.m2PerBox), price, costPrice: num(f.costPrice) ?? 0, trackStock: f.trackStock, stock: Number(f.stock) || 0, warehouseStock: Number(f.warehouseStock) || 0, lowStockAt: Number(f.lowStockAt) || 0, available: f.available, image, ...(initial && f.reason ? { reason: f.reason } : {}) };
    try { if (initial) await api.editProduct(initial.id, body); else await api.addProduct(body); onSaved(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <form className="card formgrid" onSubmit={save} aria-label={initial ? 'Edit product' : 'Add product'}>
      <label className="lbl">Name<input className="field" required value={f.name} onChange={set('name')} /></label>
      <label className="lbl">SKU (unique code)<input className="field mono" value={f.sku} onChange={set('sku')} placeholder="TILE-6060-MAT" /></label>
      <label className="lbl">Category<input className="field" required value={f.category} onChange={set('category')} placeholder="Tiles, Doors, Bathroom…" /></label>
      <label className="lbl">Family (groups sizes/finishes)<input className="field" value={f.group} onChange={set('group')} placeholder="Marble Porcelain" /></label>
      <label className="lbl">Size<input className="field" value={f.size} onChange={set('size')} placeholder="60x60cm" /></label>
      <label className="lbl">Finish<input className="field" value={f.finish} onChange={set('finish')} placeholder="Matt, Glossy…" /></label>
      <label className="lbl">Sold by<select className="field" value={f.unit} onChange={set('unit')}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></label>
      {f.unit === 'box' && <label className="lbl">m² in one box<input className="field mono" inputMode="decimal" value={f.m2PerBox} onChange={set('m2PerBox')} placeholder="1.44" /></label>}
      <label className="lbl">Selling price (GHS){f.unit === 'box' ? ' per box' : ''}<input className="field mono" inputMode="decimal" required value={f.price} onChange={set('price')} /></label>
      <label className="lbl">Cost price (GHS)<input className="field mono" inputMode="decimal" value={f.costPrice} onChange={set('costPrice')} /></label>
      <label className="lbl"><span>Track stock <input type="checkbox" checked={f.trackStock} onChange={e => setF({ ...f, trackStock: e.target.checked })} /></span><span className="hint">Turn off for items made to order.</span></label>
      {f.trackStock && <>
        <label className="lbl">{warehouse ? 'Showroom stock' : 'In stock'}<input className="field mono" inputMode="numeric" value={f.stock} onChange={set('stock')} /></label>
        {warehouse && <label className="lbl">Warehouse stock<input className="field mono" inputMode="numeric" value={f.warehouseStock} onChange={set('warehouseStock')} /></label>}
        <div className="lbl"><span>Picture (shown on quotes and invoices)</span><span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>{image && <img src={image} alt="Product" style={{ width: 56, height: 56, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 8 }} />}<label className="btn ghost small" style={{ display: 'inline-flex', cursor: 'pointer' }}>{image ? 'Change picture' : 'Add picture'}<input type="file" accept="image/*" className="sr-only" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { setImage(await shrinkPhoto(file)); } catch (x) { setErr((x as Error).message); } }} /></label>{image && <button type="button" className="linkbtn" onClick={() => setImage('')}>Remove</button>}</span></div>
        <label className="lbl">Warn when showroom stock is at or below<input className="field mono" inputMode="numeric" value={f.lowStockAt} onChange={set('lowStockAt')} /></label>
        {initial && <label className="lbl">Reason for stock change<input className="field" value={f.reason} onChange={set('reason')} placeholder="stock count, broken box…" /></label>}
      </>}
      <label className="lbl"><span>Available to sell <input type="checkbox" checked={f.available} onChange={e => setF({ ...f, available: e.target.checked })} /></span></label>
      {err && <div className="msg err wide" role="alert">{err}</div>}
      <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || bad}>{busy ? 'Saving…' : 'Save product'}</button><button type="button" className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function TransferForm({ p, onCancel, onDone }: { p: Product; onCancel: () => void; onDone: (m: string) => void }) {
  const [from, setFrom] = useState<'warehouse' | 'showroom'>('warehouse'); const [qty, setQty] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const have = from === 'warehouse' ? p.warehouseStock ?? 0 : p.stock; const n = Number(qty);
  const bad = !Number.isInteger(n) || n < 1 || n > have;
  async function go(e: React.FormEvent) { e.preventDefault(); if (busy || bad) return; setBusy(true); setErr(''); try { await api.transfer(p.id, n, from); onDone(`Moved ${n} × ${p.name} ${variantOf(p)} from ${from} to ${from === 'warehouse' ? 'showroom' : 'warehouse'}.`); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } }
  return (
    <form className="card formgrid" onSubmit={go} aria-label="Move stock">
      <h3 className="display wide" style={{ margin: 0 }}>Move stock: {p.name} {variantOf(p)}</h3>
      <div className="lbl" role="group" aria-label="Direction"><span>Direction</span><span className="seg"><button type="button" className="pill" aria-pressed={from === 'warehouse'} onClick={() => setFrom('warehouse')}>Warehouse → Showroom</button><button type="button" className="pill" aria-pressed={from === 'showroom'} onClick={() => setFrom('showroom')}>Showroom → Warehouse</button></span></div>
      <label className="lbl">Quantity (max {have})<input className="field mono" inputMode="numeric" value={qty} onChange={e => setQty(e.target.value)} autoFocus /></label>
      {qty && bad && <span className="err-text wide">Enter a whole number from 1 to {have}.</span>}
      {err && <div className="msg err wide" role="alert">{err}</div>}
      <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || bad}>{busy ? 'Moving…' : 'Move stock'}</button><button type="button" className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function ImportPanel({ existing, onClose, onDone }: { existing: Product[]; onClose: () => void; onDone: (m: string) => void }) {
  const [file, setFile] = useState(''); const [data, setData] = useState<{ rows: Record<string, string>[]; rowNumbers: number[] } | null>(null); const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const input = useRef<HTMLInputElement>(null);
  async function pick(f?: File) {
    setErr(''); setPlan(null); setData(null); if (!f) return; setFile(f.name);
    if (!/\.csv$|\.txt$/i.test(f.name)) { setErr('This must be a CSV file. In Excel choose File → Save As → "CSV (Comma delimited)", then upload that.'); return; }
    const text = await f.text(); const { headers, rows, rowNumbers } = csvToObjects(text);
    if (!rows.length) { setErr('That file has no product rows. Download the template to see the layout.'); return; }
    if (rows.length > MAX_IMPORT_ROWS) { setErr(`That file has ${rows.length} rows. The limit is ${MAX_IMPORT_ROWS} per upload. Split it into smaller files.`); return; }
    if (!headers.includes('sku') && !headers.includes('name')) { setErr('Could not find a "sku" or "name" column. Use the template headers on the first row.'); return; }
    setData({ rows, rowNumbers }); setPlan(planImport(rows, existing, rowNumbers));
  }
  async function commit() {
    if (!data || !plan || plan.errors.length || busy) return; setBusy(true); setErr('');
    try { const r = await api.importProducts(data.rows, data.rowNumbers); onDone(`Import complete: ${r.created ?? 0} added, ${r.updated ?? 0} updated.`); }
    catch (e) { const x = e as { body?: { errors?: ImportPlan['errors'] } }; if (x.body?.errors) setPlan(p => p && { ...p, errors: x.body!.errors! }); setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <section className="card" aria-label="Bulk import" style={{ display: 'grid', gap: 12 }}>
      <div className="row"><h3 className="display" style={{ margin: 0 }}>Bulk import products</h3><button className="linkbtn" onClick={onClose}>Close</button></div>
      <ol className="steps"><li><button className="linkbtn" onClick={() => download('limepos-product-template.csv', PRODUCT_TEMPLATE_CSV)}>Download the template</button> and fill in one row per product (each size and finish is its own row with its own SKU).</li>
        <li>In Excel use File → Save As → <b>CSV (Comma delimited)</b>.</li><li>Choose the file below. Nothing is saved until you press Import.</li></ol>
      <p className="hint" style={{ margin: 0 }}>Existing products are matched by SKU and updated; a blank cell leaves that field unchanged. Up to {MAX_IMPORT_ROWS} rows per file.</p>
      <div><input ref={input} type="file" accept=".csv,text/csv" aria-label="Choose CSV file" onChange={e => pick(e.target.files?.[0])} />{file && <span className="hint"> {file}</span>}</div>
      {err && <div className="msg err" role="alert">{err}</div>}
      {plan && <>
        <div className="msg note" role="status" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
          <span><b>{plan.creates.length}</b> new · <b>{plan.updates.length}</b> to update · <b className={plan.errors.length ? 'err-text' : ''}>{plan.errors.length}</b> error{plan.errors.length === 1 ? '' : 's'}</span>
          {plan.errors.length > 0 && <span>Fix these in your spreadsheet and choose the file again. Row numbers match the rows in your spreadsheet.</span>}
        </div>
        {plan.errors.length > 0 && <div style={{ overflowX: 'auto', maxHeight: 260 }}><table><thead><tr><th>Row</th><th>Column</th><th>Problem</th></tr></thead><tbody>{plan.errors.slice(0, 100).map((e, i) => <tr key={i}><td className="mono">{e.row}</td><td>{e.field}</td><td>{e.message}</td></tr>)}</tbody></table>{plan.errors.length > 100 && <p className="hint">…and {plan.errors.length - 100} more. Fix the first ones and re-check.</p>}</div>}
        {plan.warnings.length > 0 && <details><summary>{plan.warnings.length} note{plan.warnings.length === 1 ? '' : 's'} (not blocking)</summary><ul>{plan.warnings.slice(0, 50).map((w, i) => <li key={i}>Row {w.row}: {w.message}</li>)}</ul></details>}
        <div><button className="btn" disabled={busy || plan.errors.length > 0 || plan.creates.length + plan.updates.length === 0} onClick={commit}>{busy ? 'Importing…' : `Import ${plan.creates.length + plan.updates.length} product${plan.creates.length + plan.updates.length === 1 ? '' : 's'}`}</button></div>
      </>}
    </section>
  );
}
