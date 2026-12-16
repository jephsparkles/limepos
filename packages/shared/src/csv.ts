/** Small RFC 4180 parser: quoted fields, escaped quotes, commas/newlines inside quotes, CRLF, BOM. Excel: Save As > CSV. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], f = '', q = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const normHeader = (h: string) => h.trim().toLowerCase().replace(/[\s\-/]+/g, '_').replace(/[^a-z0-9_]/g, '');
/** First row = headers. Returns one object per data row; fully blank rows are dropped. `rowNumber` is the spreadsheet row (header = 1). */
export function csvToObjects(text: string): { headers: string[]; rows: Record<string, string>[]; rowNumbers: number[] } {
  const t = parseCsv(text); if (!t.length) return { headers: [], rows: [], rowNumbers: [] };
  const headers = t[0].map(normHeader); const rows: Record<string, string>[] = []; const rowNumbers: number[] = [];
  t.slice(1).forEach((r, i) => { if (r.every(c => c.trim() === '')) return; const o: Record<string, string> = {}; headers.forEach((h, k) => { if (h) o[h] = (r[k] ?? '').trim(); }); rows.push(o); rowNumbers.push(i + 2); });
  return { headers, rows, rowNumbers };
}
export const toCsv = (rows: string[][]) => rows.map(r => r.map(c => /[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\r\n') + '\r\n';
