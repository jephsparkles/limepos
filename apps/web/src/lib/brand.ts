/** Business branding: a primary colour and a logo. Everything is derived from one hex colour so text stays readable on it. */
export const DEFAULT_BRAND = '#12922B';
export const PRESETS = ['#12922B', '#1769E0', '#0E7C86', '#7A3FD1', '#C2185B', '#D84315', '#B7791F', '#1F2A44'];
type HSL = [number, number, number];
const clamp = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n));
export const validHex = (h: string) => /^#[0-9a-fA-F]{6}$/.test(h);
export function hexToHsl(hex: string): HSL {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (mx + mn) / 2; const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; return [(h * 60 + 360) % 360, s * 100, l * 100];
}
export function hslToHex([h, s, l]: HSL): string {
  s = clamp(s) / 100; l = clamp(l) / 100; const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + [f(0), f(8), f(4)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const lum = (hex: string) => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const pickInk = (bg: string) => (contrast(bg, '#ffffff') >= contrast(bg, '#111111') ? '#ffffff' : '#111111');
/** Moves lightness until the colour reaches the contrast needed against `against`. */
function reach(hex: string, against: string, min: number, dir: -1 | 1): string {
  let [h, s, l] = hexToHsl(hex); let out = hex; for (let i = 0; i < 40 && contrast(out, against) < min; i++) { l = clamp(l + dir * 2); out = hslToHex([h, s, l]); } return out;
}
export function brandCss(hex: string): string {
  const [h, s] = hexToHsl(hex); const base = reach(hex, '#ffffff', 4.5, -1);   // safe behind white text
  const sat = clamp(s, 25, 90);
  const side1 = hslToHex([h, sat, Math.min(hexToHsl(base)[2], 26)]), side2 = hslToHex([h, sat, Math.min(hexToHsl(base)[2], 26) - 8]);
  const navOn = hslToHex([h, clamp(s, 45, 90), 66]);
  const textL = reach(hex, '#ffffff', 4.5, -1), textD = reach(hex, '#151D16', 4.5, 1), chartD = reach(hex, '#151D16', 3, 1);
  const light = `--brandgreen:${base};--lime:${base};--on-lime:${pickInk(base)};--side1:${side1};--side2:${side2};--nav-on:${navOn};--nav-on-ink:${hslToHex([h, 60, 9])};--green-text:${textL};--chart:${base};--chart-soft:${hslToHex([h, clamp(s, 30, 70), 92])};--tile-a:${hslToHex([h, sat, Math.max(14, hexToHsl(base)[2] - 6)])};--tile-b:${hslToHex([h, sat, Math.min(46, hexToHsl(base)[2] + 6)])};`;
  const dark = `--green-text:${textD};--chart:${chartD};--chart-soft:${hslToHex([h, clamp(s, 25, 50), 17])};--brandgreen:${base};--lime:${base};--on-lime:${pickInk(base)};`;
  return `:root{${light}}[data-theme=dark]{${dark}}`;
}
/** Applies (or removes) the business colours for the whole app. */
export function injectBrand(hex?: string) {
  let el = document.getElementById('brand-css'); if (!hex || !validHex(hex) || hex.toLowerCase() === DEFAULT_BRAND.toLowerCase()) { el?.remove(); return; }
  if (!el) { el = document.createElement('style'); el.id = 'brand-css'; document.head.appendChild(el); } el.textContent = brandCss(hex);
}
/** Shrinks a picked image to at most 256px and returns a small data URL (PNG keeps transparent logos; large ones fall back to JPEG). */
export async function shrinkLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture file (PNG or JPG).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That picture could not be read. Try a PNG or JPG.')); i.src = url; });
    const k = Math.min(1, 256 / Math.max(img.width, img.height)); const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, w, h);
    let out = c.toDataURL('image/png');
    if (out.length > 110_000) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); out = c.toDataURL('image/jpeg', 0.85); }
    if (out.length > 140_000) throw new Error('That picture is too detailed. Use a simpler logo.');
    return out;
  } finally { URL.revokeObjectURL(url); }
}
/** A small product picture for quotes and invoices: at most 160px, JPEG, kept well under the 100k limit. */
export async function shrinkPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture file (PNG or JPG).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That picture could not be read. Try a PNG or JPG.')); i.src = url; });
    const k = Math.min(1, 160 / Math.max(img.width, img.height)); const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}
