import { describe, it, expect } from 'vitest';
import { brandCss, contrast, hexToHsl, hslToHex, pickInk, validHex } from './brand';
describe('brand colours', () => {
  it('round-trips hex through hsl', () => { for (const h of ['#12922B', '#1769E0', '#C2185B']) expect(hslToHex(hexToHsl(h)).toLowerCase()).toBe(h.toLowerCase()); });
  it('validates hex', () => { expect(validHex('#12922B')).toBe(true); expect(validHex('12922B')).toBe(false); expect(validHex('#fff')).toBe(false); });
  it('picks readable ink', () => { expect(pickInk('#FFEB3B')).toBe('#111111'); expect(pickInk('#1F2A44')).toBe('#ffffff'); });
  it('even a very light brand colour stays readable behind white text', () => { const css = brandCss('#FFF176'); const m = /--brandgreen:(#[0-9a-f]{6})/.exec(css)!; expect(contrast(m[1], '#ffffff')).toBeGreaterThanOrEqual(4.5); });
  it('dark theme text colour is readable on the dark card', () => { const css = brandCss('#1F2A44'); const m = /\[data-theme=dark\]\{--green-text:(#[0-9a-f]{6})/.exec(css)!; expect(contrast(m[1], '#151D16')).toBeGreaterThanOrEqual(4.5); });
});
