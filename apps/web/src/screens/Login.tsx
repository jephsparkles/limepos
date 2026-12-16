import { useState } from 'react';
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { auth, signupState } from '../lib/firebase';
import { api, setTokenProvider } from '../lib/api';
import { errText } from '../lib/errors';
import { TypePicker } from './Setup';
import { authErrorMessage } from '../lib/session';

export function Login({ noAccess, onRecheck, onSignOut }: { noAccess: string | null; onRecheck: () => void; onSignOut: () => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in'); const [bizName, setBizName] = useState(''); const [bizType, setBizType] = useState(''); const [yourName, setYourName] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [info, setInfo] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy || !auth) return;
    setBusy(true); setError(''); setInfo('');
    try { await signInWithEmailAndPassword(auth, email.trim(), password); }
    catch (err) { setError(authErrorMessage((err as { code?: string }).code ?? '')); }
    finally { setBusy(false); }
  }
  async function signUp(e: React.FormEvent) {
    e.preventDefault(); if (busy || !auth) return;
    setBusy(true); setError(''); setInfo(''); signupState.inFlight = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      try {
        await updateProfile(cred.user, { displayName: yourName.trim() });
        setTokenProvider(() => cred.user.getIdToken());
        await api.signup({ businessName: bizName.trim(), type: bizType });
        await cred.user.getIdToken(true);   // pick up the new owner claims
      } catch (x) {
        setError(`Your account was created, but the business could not be set up yet: ${errText(x)} Sign in to finish setup.`);
      }
    } catch (err) { setError(authErrorMessage((err as { code?: string }).code ?? '')); }
    finally { signupState.inFlight = false; setBusy(false); onRecheck(); }
  }
  async function reset() {
    if (!auth) return; setError(''); setInfo('');
    if (!email.trim()) { setError('Type your email above first, then tap "Forgot password?".'); return; }
    try { await sendPasswordResetEmail(auth, email.trim()); } catch { /* same answer either way, so accounts cannot be probed */ }
    setInfo('If that email has an account, a reset link is on its way. Check your inbox and spam.');
  }

  if (noAccess) return (
    <main style={{ maxWidth: 420, margin: '10vh auto', padding: 20, display: 'grid', gap: 12 }}>
      <h1 className="display" style={{ fontSize: 26, margin: 0 }}>Almost there</h1>
      <p role="status">You are signed in as <b>{noAccess}</b>, but this account is not assigned to a business yet. Ask the owner to add you, then check again.</p>
      <button className="btn" onClick={onRecheck}>Check again</button>
      <button className="btn ghost" onClick={onSignOut}>Sign out</button>
    </main>
  );
  if (mode === 'up') return (
    <main style={{ maxWidth: 520, margin: '6vh auto', padding: 20 }}>
      <h1 className="display" style={{ fontSize: 28, margin: '0 0 4px' }}><span style={{ color: 'var(--green-text)' }}>LIME</span> POS</h1>
      <p className="hint" style={{ marginTop: 0 }}>Create your business account. You become the owner and can add your team afterwards.</p>
      <form onSubmit={signUp} style={{ display: 'grid', gap: 12 }}>
        <label className="lbl">Business name<input className="field" required minLength={2} value={bizName} onChange={e => setBizName(e.target.value)} /></label>
        <TypePicker value={bizType} onChange={setBizType} />
        <label className="lbl">Your name<input className="field" required autoComplete="name" value={yourName} onChange={e => setYourName(e.target.value)} /></label>
        <label className="lbl">Email<input className="field" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="lbl">Password (6+ characters)<input className="field" type="password" autoComplete="new-password" minLength={6} required value={password} onChange={e => setPassword(e.target.value)} /></label>
        {error && <div className="msg err" role="alert">{error}</div>}
        <button className="btn" disabled={busy || !bizType || bizName.trim().length < 2 || !yourName.trim() || !email || password.length < 6}>{busy ? 'Creating…' : 'Create account'}</button>
        <button className="linkbtn" type="button" onClick={() => { setMode('in'); setError(''); }} style={{ justifySelf: 'start' }}>I already have an account</button>
      </form>
    </main>
  );
  return (
    <main style={{ maxWidth: 420, margin: '10vh auto', padding: 20 }}>
      <h1 className="display" style={{ fontSize: 28, margin: '0 0 4px' }}><span style={{ color: 'var(--green-text)' }}>LIME</span> POS</h1>
      <p className="hint" style={{ marginTop: 0 }}>Sign in with the email and password your manager gave you.</p>
      <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
        <label className="lbl">Email<input className="field" type="email" autoComplete="username" inputMode="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="lbl">Password<input className="field" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
        {error && <div className="msg err" role="alert">{error}</div>}
        {info && <div className="msg ok" role="status">{info}</div>}
        <button className="btn" type="submit" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <button className="linkbtn" type="button" onClick={reset} style={{ justifySelf: 'start' }}>Forgot password?</button>
        <button className="linkbtn" type="button" onClick={() => { setMode('up'); setError(''); setInfo(''); }} style={{ justifySelf: 'start' }}>New business? Create an account</button>
      </form>
    </main>
  );
}
