import { useCallback, useEffect, useState } from 'react';
import type { Module, Role, Session, StaffMember } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';

export function Staff({ me, modules }: { me: Session; modules: Module[] }) {
  const canManage = me.role === 'owner';
  const roles: Role[] = ['manager', 'attendant', ...(modules.includes('kitchen') ? ['kitchen' as Role] : [])];
  const [list, setList] = useState<StaffMember[]>([]); const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading'); const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false); const [link, setLink] = useState<{ who: string; url: string } | null>(null); const [copied, setCopied] = useState(false);
  const load = useCallback(() => api.staff().then(s => { setList(s); setState('ok'); }).catch(e => { setErr(errText(e)); setState('failed'); }), []);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); await load(); } catch (e) { setErr(errText(e)); } };
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); setCopied(true); } catch { setErr('Could not copy. Select the link and copy it by hand.'); } };

  return (
    <div className="page">
      <div className="row"><h2 className="display" style={{ margin: 0 }}>Staff</h2>{canManage && <button className="btn small" onClick={() => setAdding(true)}>Add staff member</button>}</div>
      {!canManage && <p className="hint">Only the owner can add or change staff. You can allow an attendant to make quotes and invoices below.</p>}
      <p className="hint" style={{ margin: 0 }}>Quotes and invoices are for management. Tick the box beside an attendant to let them create quotes and invoices and take payments on them. They still cannot cancel invoices or give credit notes and refunds.</p>
      {err && <div className="msg err" role="alert">{err}</div>}
      {link && (
        <div className="msg ok" role="status">
          <b>{link.who} can now sign in.</b>
          <span>Send them this link privately (WhatsApp or SMS). It lets them choose a password. Anyone with the link can take over the account, so do not post it anywhere. It is shown once.</span>
          <input className="field mono" readOnly aria-label="Password link" value={link.url} onFocus={e => e.target.select()} />
          <span><button className="btn small" onClick={() => copy(link.url)}>{copied ? 'Copied' : 'Copy link'}</button> <button className="linkbtn" onClick={() => { setLink(null); setCopied(false); }}>Done</button></span>
        </div>)}
      {adding && <AddStaff roles={roles} onCancel={() => setAdding(false)} onAdded={(s, url) => { setAdding(false); setLink({ who: s.name, url }); setCopied(false); load(); }} />}
      {state === 'loading' && <p className="hint" role="status">Loading…</p>}
      {state === 'ok' && !list.length && <div className="empty">No staff yet. Add the people who will serve customers.</div>}
      {list.length > 0 && <div className="card" style={{ padding: 0, overflowX: 'auto' }}><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Quotes &amp; invoices</th><th>Status</th>{canManage && <th></th>}</tr></thead><tbody>
        {list.map(s => { const locked = s.role === 'owner' || s.uid === me.uid; return (
          <tr key={s.uid}><td><b>{s.name}</b></td><td>{s.email}</td>
            <td>{canManage && !locked ? <select className="field" aria-label={`Role for ${s.name}`} value={s.role} onChange={e => act(() => api.editStaff(s.uid, { role: e.target.value }))}>{[...new Set([...roles, s.role])].map(r => <option key={r}>{r}</option>)}</select> : s.role}</td>
            <td>{s.role === 'attendant' ? <label className="chk"><input type="checkbox" checked={!!s.grants?.includes('invoicing')} aria-label={`Allow ${s.name} to create quotes and invoices`} onChange={e => act(() => api.setGrants(s.uid, e.target.checked ? ['invoicing'] : []))} /> Allowed</label> : <span className="hint">{s.role === 'kitchen' ? 'Not applicable' : 'Always'}</span>}</td>
            <td>{s.disabled ? <span className="low">Disabled</span> : 'Active'}</td>
            {canManage && <td>{!locked && <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button className="btn ghost small" onClick={() => act(() => api.editStaff(s.uid, { disabled: !s.disabled }))}>{s.disabled ? 'Enable' : 'Disable'}</button>
              <button className="btn ghost small" onClick={() => act(async () => { const r = await api.resetLink(s.uid); setLink({ who: s.name, url: r.resetLink }); setCopied(false); })}>New password link</button></span>}</td>}
          </tr>); })}
      </tbody></table></div>}
    </div>
  );
}

function AddStaff({ roles, onCancel, onAdded }: { roles: Role[]; onCancel: () => void; onAdded: (s: StaffMember, link: string) => void }) {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [role, setRole] = useState<Role>('attendant'); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function go(e: React.FormEvent) { e.preventDefault(); if (busy) return; setBusy(true); setErr(''); try { const r = await api.addStaff({ name: name.trim(), email: email.trim(), role }); onAdded(r.staff, r.resetLink); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } }
  return (
    <form className="card formgrid" onSubmit={go} aria-label="Add staff member">
      <label className="lbl">Name<input className="field" required value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="lbl">Email<input className="field" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="lbl">Role<select className="field" value={role} onChange={e => setRole(e.target.value as Role)}>{roles.map(r => <option key={r}>{r}</option>)}</select></label>
      <p className="hint wide" style={{ margin: 0 }}>Managers run products and reports. Attendants take sales and orders{roles.includes('kitchen') ? '. Kitchen staff only see the kitchen screen' : ''}.</p>
      {err && <div className="msg err wide" role="alert">{err}</div>}
      <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy || !name.trim() || !email.trim()}>{busy ? 'Adding…' : 'Add and get password link'}</button><button type="button" className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
