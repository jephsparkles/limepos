import { useState } from 'react';
import { browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, GoogleAuthProvider, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signInWithPopup, updateProfile } from 'firebase/auth';
import { auth, signupState } from '../lib/firebase';
import { api, setTokenProvider } from '../lib/api';
import { errText } from '../lib/errors';
import { TypePicker } from './Setup';
import { authErrorMessage } from '../lib/session';
import { Logo } from '../components/Brand';
import { Icon } from '../components/Icon';
import type { IconName } from '../lib/nav';

const FEATURES: { label: string; icon: IconName }[] = [{ label: 'Sales & CRM', icon: 'cart' }, { label: 'Procurement', icon: 'sales' }, { label: 'Inventory', icon: 'box' }, { label: 'Finance', icon: 'coins' }, { label: 'HR & Payroll', icon: 'people' }, { label: 'Projects', icon: 'briefcase' }, { label: 'Facilities', icon: 'building' }, { label: 'Reports & Analytics', icon: 'chart' }];
/** Split layout: brand panel on the left, the form card on the right. Drop a photo at apps/web/public/login-hero.jpg to show it behind the left panel. */
function AuthShell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <main className="auth">
      <section className="auth-hero" aria-label="About LimePOS ERP">
        <div className="hero-logo"><Logo size={54} onDark /></div>
        <h2 className="display">Run. Grow. <span>Thrive.</span></h2>
        <p className="hero-sub">Your Complete Business Management Solution</p>
        <ul className="feat">{FEATURES.map(f => <li key={f.label}><span><Icon name={f.icon} size={26} /></span>{f.label}</li>)}</ul>
        <p className="hero-tag"><span aria-hidden="true">🚀</span> Empowering Businesses<br />for a Smarter Tomorrow</p>
      </section>
      <section className={`auth-card${wide ? ' wide' : ''}`}>{children}<p className="copy">© {new Date().getFullYear()} LimePOS ERP. All rights reserved.</p></section>
    </main>
  );
}

export function Login({ noAccess, onRecheck, onSignOut }: { noAccess: string | null; onRecheck: () => void; onSignOut: () => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in'); const [bizName, setBizName] = useState(''); const [bizType, setBizType] = useState(''); const [yourName, setYourName] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [info, setInfo] = useState('');
  const [remember, setRemember] = useState(true); const [showPw, setShowPw] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy || !auth) return;
    setBusy(true); setError(''); setInfo('');
    try { await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence); await signInWithEmailAndPassword(auth, email.trim(), password); }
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
  async function google() {
    if (busy || !auth) return; setBusy(true); setError(''); setInfo('');
    try { await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence); await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (err) {
      const code = (err as { code?: string }).code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') { /* they changed their mind */ }
      else if (code === 'auth/operation-not-allowed') setError('Google sign-in is not switched on for this business system yet. Use your email and password.');
      else if (code === 'auth/popup-blocked') setError('Your browser blocked the Google window. Allow pop-ups for this site and try again.');
      else setError(authErrorMessage(code));
    } finally { setBusy(false); }
  }
  async function reset() {
    if (!auth) return; setError(''); setInfo('');
    if (!email.trim()) { setError('Type your email above first, then tap "Forgot password?".'); return; }
    try { await sendPasswordResetEmail(auth, email.trim()); } catch { /* same answer either way, so accounts cannot be probed */ }
    setInfo('If that email has an account, a reset link is on its way. Check your inbox and spam.');
  }

  if (noAccess) return (
    <AuthShell>
      <h1 className="display auth-h">Almost there</h1>
      <p role="status" className="auth-sub">You are signed in as <b>{noAccess}</b>, but this account is not assigned to a business yet. Ask the owner to add you, then check again.</p>
      <div style={{ display: 'grid', gap: 10 }}><button className="btn signin" onClick={onRecheck}>Check again</button><button className="btn ghost" onClick={onSignOut}>Sign out</button></div>
    </AuthShell>
  );
  if (mode === 'up') return (
    <AuthShell wide>
      <h1 className="display auth-h">Create your business</h1>
      <p className="auth-sub">You become the owner and can add your team afterwards.</p>
      <form onSubmit={signUp} style={{ display: 'grid', gap: 12 }}>
        <label className="lbl">Business name<input className="field" required minLength={2} value={bizName} onChange={e => setBizName(e.target.value)} /></label>
        <TypePicker value={bizType} onChange={setBizType} />
        <label className="lbl">Your name<input className="field" required autoComplete="name" value={yourName} onChange={e => setYourName(e.target.value)} /></label>
        <label className="lbl">Email<input className="field" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="lbl">Password (6+ characters)<input className="field" type="password" autoComplete="new-password" minLength={6} required value={password} onChange={e => setPassword(e.target.value)} /></label>
        {error && <div className="msg err" role="alert">{error}</div>}
        <button className="btn signin" disabled={busy || !bizType || bizName.trim().length < 2 || !yourName.trim() || !email || password.length < 6}>{busy ? 'Creating…' : 'Create account'}</button>
        <button className="linkbtn" type="button" onClick={() => { setMode('in'); setError(''); }} style={{ justifySelf: 'start' }}>I already have an account</button>
      </form>
    </AuthShell>
  );
  return (
    <AuthShell>
      <div className="auth-logo"><Logo size={46} /></div>
      <h1 className="display auth-h">Welcome Back!</h1>
      <p className="auth-sub">Sign in to access your LimePOS ERP account</p>
      <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
        <label className="inp"><span className="sr-only">Email address</span><Icon name="user" size={20} /><input type="email" autoComplete="username" inputMode="email" required placeholder="Email address" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="inp"><span className="sr-only">Password</span><span aria-hidden="true">🔒</span><input type={showPw ? 'text' : 'password'} autoComplete="current-password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
          <button type="button" className="eye" aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw} onClick={() => setShowPw(v => !v)}>{showPw ? '🙈' : '👁️'}</button></label>
        <div className="row"><label className="chk"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember me</label><button className="linkbtn" type="button" onClick={reset}>Forgot Password?</button></div>
        {error && <div className="msg err" role="alert">{error}</div>}
        {info && <div className="msg ok" role="status">{info}</div>}
        <button className="btn signin" type="submit" disabled={busy || !email || !password}>{busy ? 'Signing in…' : '→ Sign In'}</button>
        <div className="or"><span>or</span></div>
        <button className="btn ghost gbtn" type="button" disabled={busy} onClick={google}><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" /><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>Continue with Google</button>
      </form>
      <p className="auth-foot">New business? <button className="linkbtn" type="button" onClick={() => { setMode('up'); setError(''); setInfo(''); }}>Create an account</button><br />Staff member? Ask your administrator to add you.</p>
    </AuthShell>
  );
}
