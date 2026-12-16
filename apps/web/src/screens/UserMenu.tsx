import { useEffect, useRef, useState } from 'react';
import type { Session } from '@limepos/shared';
import { avatarColor, initials } from '../lib/avatar';
import { useTheme, type Theme } from '../lib/theme';

export const Avatar = ({ name, large }: { name: string; large?: boolean }) => <span className={`avatar${large ? ' lg' : ''}`} style={{ background: avatarColor(name) }} aria-hidden="true">{initials(name)}</span>;
const THEMES: { id: Theme; label: string }[] = [{ id: 'light', label: '☀️ Light' }, { id: 'dark', label: '🌙 Dark' }, { id: 'system', label: 'Auto' }];
const ROLE: Record<string, string> = { owner: 'Owner', manager: 'Manager', attendant: 'Attendant', kitchen: 'Kitchen' };

/** The person's avatar in the top bar. Opens account actions: profile, appearance, sign out. */
export function UserMenu({ me, business, onProfile, onSignOut }: { me: Session; business: string; onProfile: () => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false); const [theme, setTheme] = useTheme(); const wrap = useRef<HTMLDivElement>(null); const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key); return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="menuwrap" ref={wrap}>
      <button ref={btn} className="acct" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}><Avatar name={me.name} /><span className="nm">{me.name}</span><span aria-hidden="true" style={{ fontSize: 10 }}>▾</span></button>
      {open && (
        <div className="menu" role="menu" aria-label="Account">
          <div className="who"><Avatar name={me.name} large /><div style={{ minWidth: 0 }}><b>{me.name}</b><span className="hint">{ROLE[me.role] ?? me.role} · {business}</span></div></div>
          <hr />
          <button className="menuitem" role="menuitem" onClick={() => { setOpen(false); onProfile(); }}><span aria-hidden="true">👤</span>Profile &amp; settings</button>
          <div role="group" aria-label="Appearance"><div className="hint" style={{ padding: '6px 10px 2px' }}>Appearance</div>
            <div className="themeseg">{THEMES.map(t => <button key={t.id} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>{t.label}</button>)}</div></div>
          <hr />
          <button className="menuitem danger" role="menuitem" onClick={() => { setOpen(false); onSignOut(); }}><span aria-hidden="true">↪</span>Sign out</button>
        </div>)}
    </div>
  );
}
