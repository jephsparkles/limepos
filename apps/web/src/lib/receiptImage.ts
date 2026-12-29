import { fmtGHS, type Business } from '@limepos/shared';
import type { Receipt } from './receipt';
const METHOD: Record<string, string> = { cash: 'Cash', momo: 'Mobile money', card: 'Card', bank: 'Bank transfer', cheque: 'Cheque' };

/** Draws the receipt onto a canvas and returns it as a PNG, so it can be shared as a picture. */
const loadImg = (src: string) => new Promise<HTMLImageElement | null>(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
export async function receiptImage(r: Receipt, b: Business): Promise<Blob> {
  const logo = b.logo ? await loadImg(b.logo) : null; const accent = /^#[0-9a-fA-F]{6}$/.test(b.brandColor ?? '') ? b.brandColor! : '#12922B'; const LH = logo ? 84 : 0;
  const W = 600, P = 36, f = (px: number, w = 400) => `${w} ${px}px Arial, Helvetica, sans-serif`;
  const probe = document.createElement('canvas').getContext('2d')!; probe.font = f(24);
  const wrap = (t: string, max: number, font: string) => { probe.font = font; const out: string[] = []; let line = ''; for (const w of t.split(' ')) { const next = line ? line + ' ' + w : w; if (probe.measureText(next).width > max && line) { out.push(line); line = w; } else line = next; } if (line) out.push(line); return out; };
  const head = [b.address, b.phone, b.tin ? `TIN ${b.tin}` : ''].filter(Boolean) as string[];
  const items = r.lines.map(l => ({ name: wrap(l.name + (l.detail ? ` (${l.detail})` : ''), W - P * 2 - 150, f(24)), sub: `${l.qty} × ${l.unitPrice.toFixed(2)}`, amt: (l.qty * l.unitPrice).toFixed(2) }));
  const H = LH + 40 + 44 + head.length * 28 + 100 + items.reduce((s, i) => s + i.name.length * 30 + 34 + 12, 0) + 190 + (r.change ? 36 : 0) + 90;
  const c = document.createElement('canvas'); const s = 2; c.width = W * s; c.height = H * s; const g = c.getContext('2d')!; g.scale(s, s);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = accent; g.fillRect(0, 0, W, 10);
  let y = 62;
  if (logo) { const k = Math.min(200 / logo.width, 64 / logo.height); const lw = logo.width * k, lh = logo.height * k; g.drawImage(logo, (W - lw) / 2, 28 + (64 - lh) / 2, lw, lh); y += LH; } const centre = (t: string, font: string, color = '#111') => { g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.fillText(t, W / 2, y); };
  const row = (l: string, v: string, font = f(24), color = '#111') => { g.font = font; g.fillStyle = color; g.textAlign = 'left'; g.fillText(l, P, y); g.textAlign = 'right'; g.fillText(v, W - P, y); };
  centre(b.name, f(34, 700)); y += 34; for (const h of head) { centre(h, f(21), '#555'); y += 28; }
  y += 14; g.strokeStyle = '#ccc'; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(P, y); g.lineTo(W - P, y); g.stroke(); y += 36;
  centre(`RECEIPT ${r.number}`, f(26, 700)); y += 30;
  centre(new Date(r.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + (r.table ? ` · ${r.table}` : ''), f(21), '#555'); y += 28;
  centre(`Served by ${r.attendant}${r.customerName ? ` · ${r.customerName}` : ''}`, f(21), '#555'); y += 22;
  for (const it of items) {
    y += 20; g.setLineDash([]); g.strokeStyle = '#e5e5e5'; g.beginPath(); g.moveTo(P, y - 22); g.lineTo(W - P, y - 22); g.stroke();
    it.name.forEach((n, i) => { g.font = f(24, 600); g.fillStyle = '#111'; g.textAlign = 'left'; g.fillText(n, P, y); if (i === 0) { g.textAlign = 'right'; g.fillText(it.amt, W - P, y); } y += 30; });
    g.font = f(20); g.fillStyle = '#666'; g.textAlign = 'left'; g.fillText(it.sub, P, y); y += 14;
  }
  y += 22; g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.moveTo(P, y - 20); g.lineTo(W - P, y - 20); g.stroke(); y += 14;
  row('TOTAL', fmtGHS(r.total), f(32, 700)); y += 44;
  row(`Paid by ${METHOD[r.method] ?? r.method}${r.reference ? ` · ${r.reference}` : ''}`, fmtGHS(r.received ?? r.total), f(22), '#333'); y += 36;
  if (r.change) { row('Change', fmtGHS(r.change), f(22), '#333'); y += 36; }
  y += 34; centre('Thank you for shopping with us.', f(22, 600), accent);
  return new Promise((res, rej) => c.toBlob(bl => (bl ? res(bl) : rej(new Error('Could not draw the receipt'))), 'image/png'));
}
