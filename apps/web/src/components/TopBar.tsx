import { useEffect, useMemo, useRef, useState } from 'react';
import type { Customer, Module, Overview, Product, Session } from '@limepos/shared';
import { api } from '../lib/api';
import { readCatalogue } from '../lib/catalogue';
import { buildAlerts } from '../lib/alerts';
import { tabsFor, type Tab } from '../lib/tabs';

/** Jump-to search: screens first, then products and customers. Ctrl/Cmd+K focuses it. */
export function GlobalSearch({ me, modules, go }: { me: Session; modules: Module[]; go: (t: Tab) => void }) {
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false); const [cust, setCust] = useState<Customer[]>([]); const box = useRef<HTMLInputElement>(null); const wrap = useRef<HTMLDivElement>(null);
  const tabs = tabsFor(me.role, modules, me.grants, me.platform); const term = q.trim().toLowerCase();
  const prods = useMemo<Product[]>(() => (term.length >= 2 && tabs.some(t => t.id === 'products') ? readCatalogue().filter(p => [p.name, p.sku, p.group, p.size, p.finish].some(v => v?.toLowerCase().includes(term))).slice(0, 4) : []), [term, tabs.length]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); box.current?.focus(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  useEffect(() => { const a = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', a); return () => document.removeEventListener('mousedown', a); }, []);
  useEffect(() => {
    if (term.length < 2 || !tabs.some(t => t.id === 'customers')) { setCust([]); return; }
    const t = setTimeout(() => api.customers(q.trim()).then(r => setCust(r.slice(0, 4))).catch(() => setCust([])), 250); return () => clearTimeout(t);
  }, [term]);   // eslint-disable-line react-hooks/exhaustive-deps
  const screens = term ? tabs.filter(t => t.label.toLowerCase().includes(term)).slice(0, 5) : [];
  const pick = (t: Tab) => { go(t); setQ(''); setOpen(false); };
  const any = screens.length + prods.length + cust.length > 0;
  return (
    <div className="search" ref={wrap}>
      <span aria-hidden="true">🔍</span>
      <input ref={box} role="combobox" aria-expanded={open && term.length > 0} aria-label="Search screens, products and customers" placeholder="Search anything… (e.g. invoice, customer, stock)" value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); box.current?.blur(); } if (e.key === 'Enter') { const t = screens[0]?.id ?? (prods[0] ? 'products' : cust[0] ? 'customers' : null); if (t) pick(t as Tab); } }} />
      <kbd aria-hidden="true">Ctrl K</kbd>
      {open && term.length > 0 && (
        <div className="results" role="listbox" aria-label="Search results">
          {screens.map(t => <button key={t.id} role="option" aria-selected={false} onClick={() => pick(t.id)}><span aria-hidden="true">↗</span><span>Go to <b>{t.label}</b></span></button>)}
          {prods.map(p => <button key={p.id} role="option" aria-selected={false} onClick={() => pick('products')}><span aria-hidden="true">📦</span><span><b>{p.name}</b> <span className="hint">{[p.size, p.finish].filter(Boolean).join(' · ')}</span></span></button>)}
          {cust.map(c => <button key={c.id} role="option" aria-selected={false} onClick={() => pick('customers')}><span aria-hidden="true">👤</span><span><b>{c.name}</b> <span className="hint">{c.phone}</span></span></button>)}
          {!any && <div className="hint" style={{ padding: 12 }}>Nothing found for "{q}".</div>}
        </div>
      )}
    </div>
  );
}

/** Bell with a count of things that need attention. Only for people who can see reports. */
export function Bell({ modules, go }: { modules: Module[]; go: (t: Tab) => void }) {
  const [o, setO] = useState<Overview | null>(null); const [open, setOpen] = useState(false); const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => { const load = () => api.overview().then(setO).catch(() => { /* the bell just stays as it was */ }); load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!open) return; const a = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); }; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; document.addEventListener('mousedown', a); document.addEventListener('keydown', k); return () => { document.removeEventListener('mousedown', a); document.removeEventListener('keydown', k); }; }, [open]);
  const items = o ? buildAlerts(o, { docs: modules.includes('documents'), jobs: modules.includes('jobs'), products: modules.includes('products') }) : [];
  return (
    <div className="menuwrap" ref={wrap}>
      <button className="iconbtn" aria-label={`Notifications${items.length ? `, ${items.length} need attention` : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}><span aria-hidden="true">🔔</span>{items.length > 0 && <span className="badge">{items.length > 9 ? '9+' : items.length}</span>}</button>
      {open && (
        <div className="menu" role="menu" aria-label="Notifications" style={{ width: 330 }}>
          <div className="hint" style={{ padding: '8px 10px 2px' }}>Needs your attention</div>
          {!items.length && <div style={{ padding: '10px' }}>✅ All clear. Nothing needs attention right now.</div>}
          {items.map(a => <button key={a.key} className="menuitem" role="menuitem" style={{ height: 'auto', padding: '8px 10px' }} onClick={() => { setOpen(false); go(a.to); }}><span aria-hidden="true">{a.icon}</span><span><b>{a.title}</b><br /><span className="hint">{a.sub}</span></span></button>)}
        </div>
      )}
    </div>
  );
}
