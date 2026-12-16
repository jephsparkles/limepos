import { useEffect, useState } from 'react';
export type Theme = 'light' | 'dark' | 'system';
const KEY = 'limepos.theme';
export const getTheme = (): Theme => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; } };
export const resolveTheme = (t: Theme): 'light' | 'dark' => t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
export function applyTheme(t: Theme) { const r = resolveTheme(t); document.documentElement.dataset.theme = r; document.documentElement.style.colorScheme = r; }
export function setTheme(t: Theme) { try { if (t === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* optional */ } applyTheme(t); window.dispatchEvent(new Event('limepos-theme')); }
/** Current choice, kept in sync across components and with the device setting while on "system". */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [t, setT] = useState<Theme>(getTheme);
  useEffect(() => { const sync = () => { setT(getTheme()); applyTheme(getTheme()); }; const mq = matchMedia('(prefers-color-scheme: dark)'); addEventListener('limepos-theme', sync); mq.addEventListener('change', sync); return () => { removeEventListener('limepos-theme', sync); mq.removeEventListener('change', sync); }; }, []);
  return [t, setTheme];
}
