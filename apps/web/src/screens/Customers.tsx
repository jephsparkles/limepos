import { useCallback, useEffect, useState } from 'react';
import { fmtGHS, type Customer, type Order, type Session } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';

const KINDS = [['individual', 'Individual'], ['contractor', 'Contractor'], ['architect', 'Architect'], ['company', 'Company']] as const;
type Detail = { customer: Customer; orders: Order[]; totals: { orders: number; spent: number } };

export function Customers({ me }: { me: Session }) {
  const [q, setQ] = useState(''); const [list, setList] = useState<Customer[]>([]); const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading'); const [err, setErr] = useState('');
  const [edit, setEdit] = useState<Customer | 'new' | null>(null); const [open, setOpen] = useState<Detail | null>(null);
  const load = useCallback(() => { setState('loading'); return api.customers(q).then(c => { setList(c); setState('ok'); }).catch(e => { setErr(errText(e)); setState('failed'); }); }, [q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const view = (c: Customer) => api.customer(c.id).then(setOpen).catch(e => setErr(errText(e)));

  return (
    <div className="page">
      <div className="row"><h2 className="display" style={{ margin: 0 }}>Customers</h2><button className="btn small" onClick={() => { setEdit('new'); setOpen(null); }}>Add customer</button></div>
      <input className="field" aria-label="Search customers" placeholder="Search by name, phone or email" value={q} onChange={e => setQ(e.target.value)} />
      {err && <div className="msg err" role="alert">{err}</div>}
      {edit && <CustomerForm key={edit === 'new' ? 'new' : edit.id} initial={edit === 'new' ? null : edit} onCancel={() => setEdit(null)} onSaved={c => { setEdit(null); load(); if (open) view(c); }} />}
      {open && !edit && (
        <section className="card" aria-label={`Customer ${open.customer.name}`}>
          <div className="row"><h3 className="display" style={{ margin: 0 }}>{open.customer.name}</h3><span><button className="btn ghost small" onClick={() => setEdit(open.customer)}>Edit</button> <button className="linkbtn" onClick={() => setOpen(null)}>Close</button></span></div>
          <p className="hint" style={{ margin: '4px 0' }}>{[KINDS.find(k => k[0] === open.customer.kind)?.[1], open.customer.phone, open.customer.email, open.customer.address].filter(Boolean).join(' · ')}</p>
          {open.customer.notes && <p style={{ margin: '4px 0' }}>{open.customer.notes}</p>}
          <p><b>{open.totals.orders}</b> order{open.totals.orders === 1 ? '' : 's'} · <b className="mono">{fmtGHS(open.totals.spent)}</b> spent</p>
          {open.orders.length > 0 && <table><thead><tr><th>Date</th><th>Items</th><th>Total</th><th>Served by</th></tr></thead><tbody>
            {open.orders.map(o => <tr key={o.id}><td>{new Date(o.createdAt).toLocaleDateString('en-GB')}</td><td>{o.items.map(i => `${i.qty}× ${i.name}`).join(', ')}</td><td className="mono">{fmtGHS(o.total)}</td><td>{o.attendantName}</td></tr>)}
          </tbody></table>}
        </section>)}
      {state === 'loading' && !list.length && <p className="hint" role="status">Loading…</p>}
      {state === 'ok' && !list.length && <div className="empty">{q ? `No customers match "${q}".` : 'No customers yet. Add the first one, or pick a customer at the till when you make a sale.'}</div>}
      {list.length > 0 && <div className="card" style={{ padding: 0, overflowX: 'auto' }}><table><thead><tr><th>Name</th><th>Type</th><th>Phone</th><th></th></tr></thead><tbody>
        {list.map(c => <tr key={c.id}><td><b>{c.name}</b></td><td>{KINDS.find(k => k[0] === c.kind)?.[1]}</td><td className="mono">{c.phone ?? '—'}</td><td><button className="btn ghost small" aria-label={`Open ${c.name}`} onClick={() => { setEdit(null); view(c); }}>Open</button></td></tr>)}
      </tbody></table></div>}
      <span className="hint">Signed in as {me.name}</span>
    </div>
  );
}

function CustomerForm({ initial, onCancel, onSaved }: { initial: Customer | null; onCancel: () => void; onSaved: (c: Customer) => void }) {
  const [f, setF] = useState({ name: initial?.name ?? '', kind: initial?.kind ?? 'individual', phone: initial?.phone ?? '', email: initial?.email ?? '', address: initial?.address ?? '', notes: initial?.notes ?? '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr('');
    try { const body = { ...f, kind: f.kind as Customer['kind'] }; onSaved(initial ? await api.editCustomer(initial.id, body) : await api.addCustomer(body)); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <form className="card formgrid" onSubmit={save} aria-label={initial ? 'Edit customer' : 'Add customer'}>
      <label className="lbl">Name<input className="field" required value={f.name} onChange={set('name')} /></label>
      <label className="lbl">Type<select className="field" value={f.kind} onChange={set('kind')}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className="lbl">Phone<input className="field" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="024 555 0142" /></label>
      <label className="lbl">Email<input className="field" type="email" value={f.email} onChange={set('email')} /></label>
      <label className="lbl wide">Site or delivery address<input className="field" value={f.address} onChange={set('address')} /></label>
      <label className="lbl wide">Notes<input className="field" value={f.notes} onChange={set('notes')} placeholder="e.g. pays within 14 days" /></label>
      {err && <div className="msg err wide" role="alert">{err}</div>}
      <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || !f.name.trim()}>{busy ? 'Saving…' : 'Save customer'}</button><button type="button" className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
