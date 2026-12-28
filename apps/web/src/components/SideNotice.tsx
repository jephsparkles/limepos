import { useEffect, useState } from 'react';
import type { Announcement } from '@limepos/shared';
import { api } from '../lib/api';

const KIND: Record<Announcement['kind'], string> = { maintenance: 'Maintenance', feature: 'New', offer: 'Offer', notice: 'Notice' };
const KEY = 'limepos.dismissed';
const gone = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };

/** The card at the foot of the menu. Its content comes from Lime POS (maintenance, new features, offers); a business cannot change it. With nothing to say it shows the tagline. */
export function SideNotice() {
  const [all, setAll] = useState<Announcement[]>([]); const [hidden, setHidden] = useState<string[]>(gone()); const [i, setI] = useState(0);
  useEffect(() => { let live = true; const load = () => api.announcements().then(a => live && setAll(a)).catch(() => { /* keep what we have; the card is optional */ }); load(); const t = setInterval(load, 10 * 60_000); return () => { live = false; clearInterval(t); }; }, []);
  const shown = all.filter(a => a.kind === 'maintenance' || !hidden.includes(a.id));
  useEffect(() => { if (shown.length < 2) return; const t = setInterval(() => setI(x => x + 1), 9000); return () => clearInterval(t); }, [shown.length]);
  const a = shown.length ? shown[i % shown.length] : undefined;
  if (!a) return <div className="promo" aria-hidden="true"><b>Juice the <span>profits</span> out of your business.</b></div>;
  const dismiss = () => { const next = [...hidden, a.id]; setHidden(next); try { localStorage.setItem(KEY, JSON.stringify(next.slice(-50))); } catch { /* optional */ } };
  return (
    <aside className={`promo notice ${a.kind}`} aria-label="Message from Lime POS">
      <div className="nhead"><span className="ntag">{KIND[a.kind]}</span>{a.kind !== 'maintenance' && <button className="nx" aria-label="Dismiss this message" onClick={dismiss}>✕</button>}</div>
      <b>{a.title}</b>{a.body && <p>{a.body}</p>}
      {a.linkUrl && <a href={a.linkUrl} target="_blank" rel="noopener noreferrer">{a.linkLabel || 'Learn more'} →</a>}
      {shown.length > 1 && <div className="ndots" aria-hidden="true">{shown.map((x, k) => <i key={x.id} className={k === i % shown.length ? 'on' : ''} />)}</div>}
    </aside>
  );
}
