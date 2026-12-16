import { describe, it, expect, beforeEach } from 'vitest';
import { getTheme, setTheme, resolveTheme } from './theme';
const store: Record<string, string> = {};
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  (globalThis as any).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); (globalThis as any).document = { documentElement: { dataset: {}, style: {} } }; (globalThis as any).window = globalThis; (globalThis as any).dispatchEvent = () => true; });
describe('theme', () => {
  it('defaults to system and remembers an explicit choice', () => { expect(getTheme()).toBe('system'); setTheme('dark'); expect(getTheme()).toBe('dark'); expect((document.documentElement.dataset as any).theme).toBe('dark'); setTheme('system'); expect(getTheme()).toBe('system'); });
  it('system follows the device', () => { expect(resolveTheme('system')).toBe('light'); (globalThis as any).matchMedia = () => ({ matches: true }); expect(resolveTheme('system')).toBe('dark'); expect(resolveTheme('light')).toBe('light'); });
});
