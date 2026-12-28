import { useState } from 'react';
import type { Business } from '@limepos/shared';
import { api, type BizInfo } from '../lib/api';
import { errText } from '../lib/errors';
import { DEFAULT_BRAND, PRESETS, injectBrand, shrinkLogo, validHex } from '../lib/brand';

/** Business details printed on every invoice, plus the tax lines added to quotes and invoices. */
export function Settings({ biz, onSaved }: { biz: Business; onSaved: (b: BizInfo) => void }) {
  const [f, setF] = useState({ name: biz.name, phone: biz.phone ?? '', email: biz.email ?? '', address: biz.address ?? '', tin: biz.tin ?? '', paymentInfo: biz.paymentInfo ?? '', terms: biz.terms ?? '' });
  const [taxes, setTaxes] = useState<{ name: string; rate: string }[]>((biz.taxes ?? []).map(t => ({ name: t.name, rate: String(t.rate) })));
  const [logo, setLogo] = useState(biz.logo ?? ''); const [color, setColor] = useState(biz.brandColor ?? ''); const [logoErr, setLogoErr] = useState('');
  const pickColor = (c: string) => { setOk(false); setColor(c); if (validHex(c)) injectBrand(c); };
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setOk(false); setF({ ...f, [k]: e.target.value }); };
  const badTax = taxes.some(t => !t.name.trim() || t.rate === '' || !(Number(t.rate) >= 0 && Number(t.rate) <= 100));
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy || badTax) return; setBusy(true); setErr(''); setOk(false);
    try { onSaved(await api.saveBusiness({ ...f, logo, brandColor: color, name: f.name.trim(), type: biz.type, taxes: taxes.map(t => ({ name: t.name.trim(), rate: Number(t.rate) })) })); setOk(true); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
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
        <label className="lbl wide">How customers pay you<input className="field" value={f.paymentInfo} onChange={set('paymentInfo')} placeholder="MoMo 024 555 0142 (Tile Hub) · Bank: GCB 1234567890" /><span className="hint">Printed under Payment details on quotes and invoices. Put each item on its own line or separate with a dot.</span></label>
        <label className="lbl wide">Terms and conditions<textarea className="field" rows={5} value={f.terms} onChange={e => setF({ ...f, terms: e.target.value })} placeholder="One term per line. Leave empty to use the standard terms." /></label>
      </section>
      <section className="card" style={{ display: 'grid', gap: 14 }} aria-label="Branding">
        <h3 className="display" style={{ margin: 0 }}>Your logo and colour</h3>
        <p className="hint" style={{ margin: 0 }}>Your logo replaces the Lime POS mark in the menu and is printed on receipts and invoices. Your colour replaces the green across the app.</p>
        <div className="row" style={{ justifyContent: 'flex-start', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="logo-prev" aria-label="Logo preview">{logo ? <img src={logo} alt="Your logo" /> : <span className="hint" style={{ textAlign: 'center' }}>No logo yet</span>}</div>
          <div style={{ display: 'grid', gap: 8 }}>
            <label className="btn ghost small" style={{ display: 'inline-flex', cursor: 'pointer' }}>{logo ? 'Change logo' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; setLogoErr(''); try { setLogo(await shrinkLogo(file)); setOk(false); } catch (x) { setLogoErr((x as Error).message); } }} /></label>
            {logo && <button type="button" className="linkbtn" style={{ justifySelf: 'start' }} onClick={() => { setLogo(''); setOk(false); }}>Remove logo</button>}
            <span className="hint">A square or wide picture works best. It is shrunk to a small size automatically.</span>
            {logoErr && <span className="err-text" role="alert">{logoErr}</span>}
          </div>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          <b>Main colour</b>
          <div className="row" style={{ justifyContent: 'flex-start', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Colour choices">
            {PRESETS.map(c => <button key={c} type="button" className="swatch" aria-label={`Use colour ${c}`} aria-pressed={(color || DEFAULT_BRAND).toLowerCase() === c.toLowerCase()} style={{ background: c }} onClick={() => pickColor(c === DEFAULT_BRAND ? '' : c)} />)}
            <input type="color" aria-label="Pick any colour" value={validHex(color) ? color : DEFAULT_BRAND} onChange={e => pickColor(e.target.value)} style={{ width: 44, height: 44, border: 0, background: 'none', padding: 0 }} />
            <input className="field mono" aria-label="Colour code" value={color} placeholder={DEFAULT_BRAND} maxLength={7} onChange={e => pickColor(e.target.value)} style={{ maxWidth: 120 }} />
            {color && <button type="button" className="linkbtn" onClick={() => pickColor('')}>Use Lime POS green</button>}
          </div>
          {color !== '' && !validHex(color) && <span className="err-text">Type a colour like #1769E0.</span>}
          <span className="hint">You see the colour straight away. Press Save to keep it for everyone on your team.</span>
        </div>
      </section>
      <section className="card" style={{ display: 'grid', gap: 10 }}>
        <h3 className="display" style={{ margin: 0 }}>Taxes added to quotes and invoices</h3>
        <p className="hint" style={{ margin: 0 }}>Each tax is a percentage of the subtotal. You decide every tax and rate: add as many as you need (up to 10), change a rate whenever the law changes, or remove one. Check current rates with your accountant or GRA. Leave empty if you do not charge tax.</p>
        {taxes.map((t, i) => (
          <div key={i} className="row" style={{ justifyContent: 'flex-start' }}>
            <input className="field" aria-label={`Tax name ${i + 1}`} value={t.name} onChange={e => { setOk(false); setTaxes(taxes.map((x, j) => j === i ? { ...x, name: e.target.value } : x)); }} placeholder="VAT" style={{ maxWidth: 220 }} />
            <input className="field mono" aria-label={`Tax rate ${i + 1} percent`} inputMode="decimal" value={t.rate} onChange={e => { setOk(false); setTaxes(taxes.map((x, j) => j === i ? { ...x, rate: e.target.value } : x)); }} placeholder="15" style={{ maxWidth: 100 }} /><span>%</span>
            <button type="button" className="linkbtn" onClick={() => setTaxes(taxes.filter((_, j) => j !== i))}>Remove</button>
          </div>))}
        {taxes.length < 10 && <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><button type="button" className="btn ghost small" onClick={() => setTaxes([...taxes, { name: '', rate: '' }])}>Add a tax</button><span className="hint">or start from:</span>{['VAT', 'NHIL', 'GETFund Levy', 'COVID-19 Levy', 'Tourism Levy', 'Withholding Tax'].filter(n => !taxes.some(t => t.name.trim().toLowerCase() === n.toLowerCase())).map(n => <button key={n} type="button" className="pill" onClick={() => { setOk(false); setTaxes([...taxes, { name: n, rate: '' }]); }}>{n}</button>)}</span>}
        {badTax && <span className="err-text">Each tax needs a name and a rate from 0 to 100.</span>}
      </section>
      {err && <div className="msg err" role="alert">{err}</div>}{ok && <div className="msg ok" role="status">Saved.</div>}
      <div><button className="btn small" disabled={busy || badTax || f.name.trim().length < 2 || (color !== '' && !validHex(color))}>{busy ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  );
}
