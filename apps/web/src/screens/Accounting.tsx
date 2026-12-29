import { useCallback, useEffect, useState } from 'react';
import { EXPENSE_CATEGORIES, fmtGHS, periodFor, toCsv, type Expense, type Financials, type Session, PAYMENT_METHODS, METHOD_INFO, type PaymentMethod } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';
import { parseAmount } from '../lib/checkout';

const today = () => new Date().toISOString().slice(0, 10);
const PRESETS = [['this_month', 'This month'], ['last_month', 'Last month'], ['last_30', 'Last 30 days'], ['this_year', 'This year']] as const;
const download = (name: string, text: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

export function Accounting({ me }: { me: Session }) {
  const [view, setView] = useState<'reports' | 'expenses'>('reports'); const [preset, setPreset] = useState<string>('this_month'); const [range, setRange] = useState(() => periodFor('this_month', today()));
  const [fin, setFin] = useState<Financials | null>(null); const [exps, setExps] = useState<Expense[]>([]); const [err, setErr] = useState(''); const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading'); const [adding, setAdding] = useState(false);
  const load = useCallback(() => { setState('loading'); return Promise.all([api.financial(range.from, range.to), api.expenses(range.from, range.to)]).then(([f, e]) => { setFin(f); setExps(e); setState('ok'); setErr(''); }).catch(e => { setErr(errText(e)); setState('failed'); }); }, [range]);
  useEffect(() => { load(); }, [load]);
  const pick = (k: (typeof PRESETS)[number][0]) => { setPreset(k); setRange(periodFor(k, today())); };
  const badRange = range.from > range.to;

  return (
    <div className="page">
      <div className="row" style={{ flexWrap: 'wrap' }}><h2 className="display" style={{ margin: 0 }}>Accounting</h2><button className="btn small" onClick={() => { setView('expenses'); setAdding(true); }}>Add expense</button></div>
      <div className="seg" role="group" aria-label="Accounting view">{([['reports', 'Reports'], ['expenses', 'Expenses']] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
      <div className="card" style={{ display: 'grid', gap: 8 }}><div className="seg" role="group" aria-label="Period">{PRESETS.map(([k, l]) => <button key={k} className="pill" aria-pressed={preset === k} onClick={() => pick(k)}>{l}</button>)}</div>
        <div className="row" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}><label className="lbl">From<input className="field" type="date" value={range.from} onChange={e => { setPreset('custom'); setRange({ ...range, from: e.target.value }); }} /></label><label className="lbl">To<input className="field" type="date" value={range.to} onChange={e => { setPreset('custom'); setRange({ ...range, to: e.target.value }); }} /></label></div>
        {badRange && <span className="err-text">The start date must be before the end date.</span>}</div>
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}
      {state === 'loading' && <p className="hint" role="status">Loading…</p>}
      {view === 'reports' && fin && !badRange && <Report f={fin} />}
      {view === 'expenses' && !badRange && <Expenses exps={exps} me={me} adding={adding} setAdding={setAdding} onChanged={load} range={range} />}
    </div>
  );
}

const Line = ({ label, value: raw, bold, hint, neg }: { label: string; value: number; bold?: boolean; hint?: string; neg?: boolean }) => { const value = raw || 0; return <div className="row line"><span>{bold ? <b>{label}</b> : label}{hint && <span className="hint"> · {hint}</span>}</span><span className={`mono${bold ? ' big' : ''}${neg && value < 0 ? ' low' : ''}`}>{bold ? <b>{fmtGHS(value)}</b> : fmtGHS(value)}</span></div>; };

function Report({ f }: { f: Financials }) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <section className="card" aria-label="Profit and loss"><h3 className="display" style={{ margin: '0 0 6px' }}>Profit &amp; loss</h3>
        <Line label="Sales at the till" value={f.revenue.pos} /><Line label="Invoiced sales" value={f.revenue.invoices} hint="before tax" /><Line label="Returns (credit notes)" value={-f.revenue.credits} />
        <Line label="Net sales" value={f.revenue.net} bold /><Line label="Cost of goods sold" value={-f.cogs} hint="estimate" /><Line label="Gross profit" value={f.grossProfit} bold hint={f.grossMarginPct === null ? undefined : `${f.grossMarginPct}% margin`} neg />
        {f.expenses.byCategory.map(c => <Line key={c.category} label={c.category} value={-c.amount} />)}<Line label="Total expenses" value={-f.expenses.total} />
        <Line label="Net profit" value={f.netProfit} bold neg />
        <p className="hint" style={{ margin: '8px 0 0' }}>Profit counts a sale when it is made, not when it is paid. Cost of goods uses each product's current cost price, so it is an estimate if prices changed. Stock you buy is not an expense until it is sold. This is a management report, not a tax return.</p></section>
      <section className="card" aria-label="Money in and out"><h3 className="display" style={{ margin: '0 0 6px' }}>Money in and out</h3>
        <Line label="Received in cash" value={f.moneyIn.cash} /><Line label="Received by MoMo" value={f.moneyIn.momo} /><Line label="Received by card" value={f.moneyIn.card} /><Line label="Received by bank transfer" value={f.moneyIn.bank} /><Line label="Received by cheque" value={f.moneyIn.cheque} /><Line label="Total received" value={f.moneyIn.total} bold />
        <Line label="Expenses paid" value={-f.moneyOut.expenses} /><Line label="Paid to suppliers" value={-f.moneyOut.suppliers} /><Line label="Refunds to customers" value={-f.moneyOut.refunds} /><Line label="Net cash movement" value={f.netCash} bold neg /></section>
      <div className="formgrid">
        <section className="card" aria-label="Customer receivables"><h3 className="display" style={{ margin: '0 0 6px' }}>Customer receivables</h3><Line label={`Total (${f.receivables.count} invoice${f.receivables.count === 1 ? '' : 's'})`} value={f.receivables.total} bold />
          <Line label="Not yet due" value={f.receivables.current} /><Line label="1–30 days late" value={f.receivables.d1_30} /><Line label="31–60 days late" value={f.receivables.d31_60} /><Line label="Over 60 days late" value={f.receivables.d60plus} /><span className="hint">As of today, whatever period is chosen.</span></section>
        <section className="card" aria-label="You owe suppliers"><h3 className="display" style={{ margin: '0 0 6px' }}>You owe suppliers</h3><Line label={`Total (${f.payables.count} order${f.payables.count === 1 ? '' : 's'})`} value={f.payables.total} bold /><span className="hint">As of today.</span></section>
        <section className="card" aria-label="Stock value"><h3 className="display" style={{ margin: '0 0 6px' }}>Stock value now</h3><Line label="At cost" value={f.stock.atCost} bold /><Line label="At selling price" value={f.stock.atRetail} /><span className="hint">Showroom and warehouse, tracked products only.</span></section>
        <section className="card" aria-label="Tax collected"><h3 className="display" style={{ margin: '0 0 6px' }}>Tax charged on invoices</h3>{f.vat.length ? f.vat.map(v => <Line key={v.name} label={v.name} value={v.collected} />) : <span className="hint">No tax charged in this period.</span>}<span className="hint">After credit notes. Tax paid to your suppliers is not tracked here. Check this with your accountant before filing.</span></section>
      </div>
    </div>
  );
}

function Expenses({ exps, me, adding, setAdding, onChanged, range }: { exps: Expense[]; me: Session; adding: boolean; setAdding: (b: boolean) => void; onChanged: () => void; range: { from: string; to: string } }) {
  const [f, setF] = useState({ date: today(), category: EXPENSE_CATEGORIES[0] as string, description: '', amount: '', method: 'cash' as PaymentMethod, reference: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const amt = parseAmount(f.amount); const bad = !f.description.trim() || amt === null || amt <= 0 || (f.method !== 'cash' && f.reference.trim().length < 4) || f.date > today();
  const live = exps.filter(e => !e.voidedAt); const total = live.reduce((s, e) => s + e.amount, 0);
  async function save(e: React.FormEvent) { e.preventDefault(); if (busy || bad) return; setBusy(true); setErr(''); try { await api.addExpense({ date: f.date, category: f.category, description: f.description.trim(), amount: amt!, method: f.method, reference: f.method === 'cash' ? undefined : f.reference.trim() }); setF({ ...f, description: '', amount: '', reference: '' }); setAdding(false); onChanged(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } }
  async function voidIt(e: Expense) { const reason = prompt(`Why void "${e.description}" (${fmtGHS(e.amount)})? It stays on record, marked void.`); if (!reason) return; try { await api.voidExpense(e.id, reason); onChanged(); } catch (x) { setErr(errText(x)); } }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {adding && <form className="card formgrid" onSubmit={save} aria-label="Add expense">
        <label className="lbl">Date<input className="field" type="date" max={today()} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
        <label className="lbl">Category<select className="field" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="lbl wide">What was it for?<input className="field" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} placeholder="December shop rent" /></label>
        <label className="lbl">Amount (GHS)<input className="field mono" inputMode="decimal" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
        <div className="lbl" role="group" aria-label="Paid by"><span>Paid by</span><span className="seg">{PAYMENT_METHODS.map(m => <button type="button" key={m} className="pill" aria-pressed={f.method === m} onClick={() => setF({ ...f, method: m })}>{METHOD_INFO[m].short}</button>)}</span></div>
        {f.method !== 'cash' && <label className="lbl">{METHOD_INFO[f.method].ref}<input className="field mono" value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} /></label>}
        {err && <div className="msg err wide" role="alert">{err}</div>}
        <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || bad}>{busy ? 'Saving…' : 'Save expense'}</button><button type="button" className="btn ghost small" onClick={() => setAdding(false)}>Cancel</button></div></form>}
      {err && !adding && <div className="msg err" role="alert">{err}</div>}
      <p style={{ margin: 0 }}>Expenses in this period: <b className="mono">{fmtGHS(total)}</b> {exps.length > 0 && <button className="linkbtn" onClick={() => download(`expenses-${range.from}-to-${range.to}.csv`, toCsv([['date', 'category', 'description', 'amount', 'method', 'reference', 'recorded_by', 'status'], ...exps.map(e => [e.date, e.category, e.description, e.amount.toFixed(2), e.method, e.reference ?? '', e.byName, e.voidedAt ? `void: ${e.voidReason}` : 'ok'])]))}>Download CSV</button>}</p>
      {!exps.length && <div className="empty">No expenses in this period. Record rent, wages, fuel and other costs here so your profit is real.</div>}
      {exps.length > 0 && <div className="card" style={{ padding: 0, overflowX: 'auto' }}><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>Paid by</th><th></th></tr></thead><tbody>
        {exps.map(e => <tr key={e.id} style={e.voidedAt ? { opacity: .6, textDecoration: 'line-through' } : undefined}><td>{e.date}</td><td>{e.category}</td><td>{e.description}{e.voidedAt && <span className="low" style={{ textDecoration: 'none', display: 'block' }}>Void: {e.voidReason}</span>}</td><td className="mono">{fmtGHS(e.amount)}</td><td>{e.method}{e.reference ? ` · ${e.reference}` : ''}<div className="hint">{e.byName}</div></td>
          <td>{me.role === 'owner' && !e.voidedAt && <button className="btn ghost small" aria-label={`Void ${e.description}`} onClick={() => voidIt(e)}>Void</button>}</td></tr>)}</tbody></table></div>}
    </div>
  );
}
