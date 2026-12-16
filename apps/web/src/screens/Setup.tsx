import { useState } from 'react';
import { BUSINESS_TYPES } from '@limepos/shared';
import { api, type BizInfo } from '../lib/api';
import { errText } from '../lib/errors';

/** Owner finishing setup of a business that has an account but no business record yet. */
export function Setup({ onDone }: { onDone: (b: BizInfo) => void }) {
  const [name, setName] = useState(''); const [type, setType] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function go(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr('');
    try { onDone(await api.putBusiness({ name: name.trim(), type })); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <main style={{ maxWidth: 560, margin: '6vh auto', padding: 20 }}>
      <h1 className="display" style={{ fontSize: 28, margin: '0 0 4px' }}>Set up your business</h1>
      <p className="hint" style={{ marginTop: 0 }}>This decides which screens your team sees. You can change the name later.</p>
      <form onSubmit={go} style={{ display: 'grid', gap: 14 }}>
        <label className="lbl">Business name<input className="field" required minLength={2} value={name} onChange={e => setName(e.target.value)} /></label>
        <TypePicker value={type} onChange={setType} />
        {err && <div className="msg err" role="alert">{err}</div>}
        <button className="btn" disabled={busy || name.trim().length < 2 || !type}>{busy ? 'Saving…' : 'Finish setup'}</button>
      </form>
    </main>
  );
}

export function TypePicker({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  return (
    <fieldset className="types"><legend className="lbl">What kind of business is it?</legend>
      {BUSINESS_TYPES.map(t => (
        <label key={t.id} className={`typecard${value === t.id ? ' on' : ''}`}>
          <input type="radio" name="btype" value={t.id} checked={value === t.id} onChange={() => onChange(t.id)} />
          <b>{t.label}</b><span className="hint">{t.blurb}</span>
        </label>))}
    </fieldset>
  );
}
