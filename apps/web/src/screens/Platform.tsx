import { useCallback, useEffect, useState } from 'react';
import type { Announcement, AnnouncementKind } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';

const KINDS: [AnnouncementKind, string][] = [['maintenance', 'Maintenance'], ['feature', 'New feature'], ['offer', 'Offer or ad'], ['notice', 'General notice']];
const blank = { kind: 'feature' as AnnouncementKind, title: '', body: '', linkUrl: '', linkLabel: '', startsAt: '', endsAt: '', active: true };
const local = (iso?: string) => iso ? iso.slice(0, 16) : '';   // value for datetime-local
const state = (a: Announcement) => !a.active ? 'Off' : a.endsAt && a.endsAt < new Date().toISOString() ? 'Ended' : a.startsAt && a.startsAt > new Date().toISOString() ? 'Scheduled' : 'Live';

/** For the Lime POS team only: what every business sees in the card at the foot of the menu. */
export function Platform() {
  const [rows, setRows] = useState<Announcement[]>([]); const [f, setF] = useState(blank); const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const load = useCallback(() => api.platformAnnouncements().then(setRows).catch(e => setErr(errText(e))), []);
  useEffect(() => { load(); }, [load]);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => { setOk(''); setF({ ...f, [k]: e.target.value }); };
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr(''); setOk('');
    try {
      await api.saveAnnouncement({ kind: f.kind, title: f.title.trim(), body: f.body.trim() || undefined, linkUrl: f.linkUrl.trim() || undefined, linkLabel: f.linkLabel.trim() || undefined, startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : undefined, endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : undefined, active: f.active }, editing ?? undefined);
      setF(blank); setEditing(null); setOk('Saved. Businesses see it within ten minutes, or when they refresh.'); load();
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  const edit = (a: Announcement) => { setEditing(a.id); setOk(''); setF({ kind: a.kind, title: a.title, body: a.body ?? '', linkUrl: a.linkUrl ?? '', linkLabel: a.linkLabel ?? '', startsAt: local(a.startsAt), endsAt: local(a.endsAt), active: a.active }); window.scrollTo({ top: 0 }); };
  const toggle = async (a: Announcement) => { try { await api.saveAnnouncement({ kind: a.kind, title: a.title, body: a.body, linkUrl: a.linkUrl, linkLabel: a.linkLabel, startsAt: a.startsAt, endsAt: a.endsAt, active: !a.active }, a.id); load(); } catch (x) { setErr(errText(x)); } };
  const del = async (a: Announcement) => { if (!confirm(`Delete "${a.title}"?`)) return; try { await api.deleteAnnouncement(a.id); load(); } catch (x) { setErr(errText(x)); } };
  return (
    <div className="page" style={{ display: 'grid', gap: 14 }}>
      <h2 className="display" style={{ margin: 0 }}>Platform notices</h2>
      <p className="hint" style={{ margin: 0 }}>Only the Lime POS team sees this screen. What you publish appears in the card at the bottom of every business's menu. Maintenance notices cannot be dismissed; the others can.</p>
      <form className="card formgrid" onSubmit={save} aria-label={editing ? 'Edit notice' : 'New notice'}>
        <label className="lbl">Type<select className="field" value={f.kind} onChange={set('kind')}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="lbl">Headline<input className="field" required maxLength={80} value={f.title} onChange={set('title')} placeholder="Planned maintenance on Sunday 2am" /></label>
        <label className="lbl wide">Message (optional)<input className="field" maxLength={400} value={f.body} onChange={set('body')} /></label>
        <label className="lbl">Link (https, optional)<input className="field" inputMode="url" value={f.linkUrl} onChange={set('linkUrl')} placeholder="https://limepos.net/news" /></label>
        <label className="lbl">Link text<input className="field" maxLength={30} value={f.linkLabel} onChange={set('linkLabel')} placeholder="Learn more" /></label>
        <label className="lbl">Show from<input className="field" type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></label>
        <label className="lbl">Show until<input className="field" type="datetime-local" value={f.endsAt} onChange={set('endsAt')} /></label>
        <label className="chk wide"><input type="checkbox" checked={f.active} onChange={e => { setOk(''); setF({ ...f, active: e.target.checked }); }} /> Switched on</label>
        {err && <div className="msg err wide" role="alert">{err}</div>}{ok && <div className="msg ok wide" role="status">{ok}</div>}
        <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || !f.title.trim()}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Publish notice'}</button>{editing && <button type="button" className="btn ghost small" onClick={() => { setEditing(null); setF(blank); }}>Cancel</button>}</div>
      </form>
      {rows.length > 0 && <div className="card" style={{ padding: 0, overflowX: 'auto' }}><table><thead><tr><th>Notice</th><th>Type</th><th>Status</th><th>Dates</th><th></th></tr></thead><tbody>
        {rows.map(a => <tr key={a.id}><td><b>{a.title}</b>{a.body && <div className="hint">{a.body}</div>}</td><td>{KINDS.find(k => k[0] === a.kind)?.[1]}</td><td><span className={`chip${state(a) === 'Live' ? '' : ' warn'}`}>{state(a)}</span></td>
          <td className="hint">{a.startsAt ? new Date(a.startsAt).toLocaleString('en-GB') : 'now'} → {a.endsAt ? new Date(a.endsAt).toLocaleString('en-GB') : 'no end'}</td>
          <td><span style={{ display: 'flex', gap: 6 }}><button className="btn ghost small" onClick={() => edit(a)}>Edit</button><button className="btn ghost small" onClick={() => toggle(a)}>{a.active ? 'Turn off' : 'Turn on'}</button><button className="btn ghost small" onClick={() => del(a)}>Delete</button></span></td></tr>)}</tbody></table></div>}
    </div>
  );
}
