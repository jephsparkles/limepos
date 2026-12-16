import { useState } from 'react';
import type { Business } from '@limepos/shared';
import { api, type BizInfo } from '../lib/api';
import { errText } from '../lib/errors';

/** Business details printed on every invoice, plus the tax lines added to quotes and invoices. */
export function Settings({ biz, onSaved }: { biz: Business; onSaved: (b: BizInfo) => void }) {
  const [f, setF] = useState({ name: biz.name, phone: biz.phone ?? '', email: biz.email ?? '', address: biz.address ?? '', tin: biz.tin ?? '', paymentInfo: biz.paymentInfo ?? '' });
  const [taxes, setTaxes] = useState<{ name: string; rate: string }[]>((biz.taxes ?? []).map(t => ({ name: t.name, rate: String(t.rate) })));
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setOk(false); setF({ ...f, [k]: e.target.value }); };
  const badTax = taxes.some(t => !t.name.trim() || t.rate === '' || !(Number(t.rate) >= 0 && Number(t.rate) <= 100));
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy || badTax) return; setBusy(true); setErr(''); setOk(false);
    try { onSaved(await api.saveBusiness({ ...f, name: f.name.trim(), type: biz.type, taxes: taxes.map(t => ({ name: t.name.trim(), rate: Number(t.rate) })) })); setOk(true); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <form className="page" onSubmit={save} aria-label="Business settings">
      <h2 className="display" style={{ margin: 0 }}>Settings</h2>
      <section className="card formgrid">
        <h3 className="display wide" style={{ margin: 0 }}>Business details on invoices</h3>
        <label className="lbl">Business name<input className="field" required value={f.name} onChange={set('name')} /></label>
        <label className="lbl">Phone<input className="field" inputMode="tel" value={f.phone} onChange={set('phone')} /></label>
        <label className="lbl">Email<input className="field" type="email" value={f.email} onChange={set('email')} /></label>
        <label className="lbl">TIN (tax ID)<input className="field" value={f.tin} onChange={set('tin')} /></label>
        <label className="lbl wide">Address<input className="field" value={f.address} onChange={set('address')} /></label>
        <label className="lbl wide">How customers pay you<input className="field" value={f.paymentInfo} onChange={set('paymentInfo')} placeholder="MoMo 024 555 0142 (Tile Hub) · Bank: GCB 1234567890" /><span className="hint">Printed at the bottom of invoices.</span></label>
      </section>
      <section className="card" style={{ display: 'grid', gap: 10 }}>
        <h3 className="display" style={{ margin: 0 }}>Taxes added to quotes and invoices</h3>
        <p className="hint" style={{ margin: 0 }}>Each tax is a percentage of the subtotal. Check the current rates with your accountant or GRA, then enter them here. Leave empty if you do not charge tax.</p>
        {taxes.map((t, i) => (
          <div key={i} className="row" style={{ justifyContent: 'flex-start' }}>
            <input className="field" aria-label={`Tax name ${i + 1}`} value={t.name} onChange={e => { setOk(false); setTaxes(taxes.map((x, j) => j === i ? { ...x, name: e.target.value } : x)); }} placeholder="VAT" style={{ maxWidth: 220 }} />
            <input className="field mono" aria-label={`Tax rate ${i + 1} percent`} inputMode="decimal" value={t.rate} onChange={e => { setOk(false); setTaxes(taxes.map((x, j) => j === i ? { ...x, rate: e.target.value } : x)); }} placeholder="15" style={{ maxWidth: 100 }} /><span>%</span>
            <button type="button" className="linkbtn" onClick={() => setTaxes(taxes.filter((_, j) => j !== i))}>Remove</button>
          </div>))}
        {taxes.length < 5 && <button type="button" className="btn ghost small" style={{ justifySelf: 'start' }} onClick={() => setTaxes([...taxes, { name: '', rate: '' }])}>Add a tax</button>}
        {badTax && <span className="err-text">Each tax needs a name and a rate from 0 to 100.</span>}
      </section>
      {err && <div className="msg err" role="alert">{err}</div>}{ok && <div className="msg ok" role="status">Saved.</div>}
      <div><button className="btn small" disabled={busy || badTax || f.name.trim().length < 2}>{busy ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  );
}
