import { describe, it, expect } from 'vitest';
import { pdfFromJpegs } from './docPdf';
describe('pdf writer', () => {
  it('makes a valid-looking PDF with one page per image', async () => {
    const b = pdfFromJpegs([{ data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), w: 10, h: 10 }, { data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), w: 10, h: 10 }]);
    const t = new TextDecoder('latin1').decode(new Uint8Array(await b.arrayBuffer()));
    expect(t.startsWith('%PDF-1.4')).toBe(true); expect(t).toContain('/Count 2'); expect(t.trimEnd().endsWith('%%EOF')).toBe(true); expect((t.match(/\/Type \/Page /g) ?? []).length).toBe(2);
    const x = Number(/startxref\n(\d+)/.exec(t)![1]); expect(t.slice(x, x + 4)).toBe('xref');
  });
});
