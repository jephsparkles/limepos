import { useState } from 'react';
import { sendPasswordResetEmail, updateProfile } from 'firebase/auth';
import type { Session } from '@limepos/shared';
import { auth, firebaseEnabled } from '../lib/firebase';
import { useTheme, type Theme } from '../lib/theme';
import { Avatar } from './UserMenu';

const ROLE: Record<string, string> = { owner: 'Owner', manager: 'Manager', attendant: 'Attendant', kitchen: 'Kitchen' };
const THEMES: { id: Theme; label: string; hint: string }[] = [{ id: 'light', label: 'Light', hint: 'Bright, best in daylight.' }, { id: 'dark', label: 'Dark', hint: 'Easier on the eyes at night.' }, { id: 'system', label: 'Match my device', hint: 'Switches automatically.' }];

export function Profile({ me, business, onRenamed }: { me: Session; business: string; onRenamed: (name: string) => void }) {
  const user = auth?.currentUser ?? null; const [theme, setTheme] = useTheme();
  const [name, setName] = useState(me.name); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const changed = name.trim() !== me.name && name.trim().length >= 2;
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!changed || busy) return; setBusy(true); setMsg(null);
    try {
      if (user) { await updateProfile(user, { displayName: name.trim() }); await user.getIdToken(true); }
      onRenamed(name.trim()); setMsg({ kind: 'ok', text: 'Name updated. New sales will show it.' });
    } catch { setMsg({ kind: 'err', text: 'Could not update your name. Check your connection and try again.' }); } finally { setBusy(false); }
  }
  async function resetPw() {
    if (!user?.email || !auth) return; setMsg(null);
    try { await sendPasswordResetEmail(auth, user.email); setMsg({ kind: 'ok', text: `A password reset link was sent to ${user.email}. Check your inbox and spam.` }); } catch { setMsg({ kind: 'err', text: 'Could not send the email. Try again in a moment.' }); }
  }
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <h2 className="display" style={{ margin: 0 }}>Profile &amp; settings</h2>
      <section className="card" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}><Avatar name={me.name} large /><div><b style={{ fontSize: 18 }}>{me.name}</b><div className="hint">{ROLE[me.role] ?? me.role} · {business}</div>{user?.email && <div className="hint">{user.email}</div>}</div></section>
      {msg && <div className={`msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>{msg.text}</div>}
      <form className="card" onSubmit={save} style={{ display: 'grid', gap: 10 }} aria-label="Your details">
        <h3 className="display" style={{ margin: 0 }}>Your details</h3>
        <label className="lbl">Display name<input className="field" value={name} onChange={e => setName(e.target.value)} disabled={!firebaseEnabled} /><span className="hint">{firebaseEnabled ? 'Shown on the sales and orders you take.' : 'Demo mode: names cannot be changed.'}</span></label>
        <div><button className="btn small" disabled={!changed || busy || !firebaseEnabled}>{busy ? 'Saving…' : 'Save name'}</button></div>
      </form>
      <section className="card" style={{ display: 'grid', gap: 10 }}>
        <h3 className="display" style={{ margin: 0 }}>Appearance</h3>
        <div className="seg" role="group" aria-label="Theme">{THEMES.map(t => <button key={t.id} className="pill" aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>{t.label}</button>)}</div>
        <span className="hint">{THEMES.find(t => t.id === theme)?.hint} This is remembered on this device only.</span>
      </section>
      {firebaseEnabled && user?.email && <section className="card" style={{ display: 'grid', gap: 10 }}>
        <h3 className="display" style={{ margin: 0 }}>Password</h3><span className="hint">We will email you a link to choose a new password.</span>
        <div><button className="btn ghost small" onClick={resetPw}>Email me a reset link</button></div></section>}
    </div>
  );
}
