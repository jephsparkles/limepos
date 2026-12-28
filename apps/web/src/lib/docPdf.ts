import type { Business, Doc } from '@limepos/shared';
import { docHtml } from './printDoc';

const W = 794, H = 1123, SCALE = 2;   // A4 at 96 dpi, drawn at double resolution

/** Draws the document page into a canvas through an SVG foreignObject, so the PDF looks exactly like the print view. */
async function render(d: Doc, b: Business): Promise<HTMLCanvasElement> {
  const html = new DOMParser().parseFromString(docHtml(d, b, { print: false }), 'text/html');
  const style = (html.querySelector('style')?.textContent ?? '').replace('body{', '.pdfroot{'); html.querySelectorAll('script,style').forEach(x => x.remove());
  const body = new XMLSerializer().serializeToString(html.body).replace(/^<body[^>]*>/, '<div xmlns="http://www.w3.org/1999/xhtml">').replace(/<\/body>$/, '</div>');
  const probe = document.createElement('iframe'); probe.style.cssText = `position:fixed;left:-9999px;width:${W}px;height:10px;border:0`; document.body.appendChild(probe);
  probe.contentDocument!.write(docHtml(d, b, { print: false })); probe.contentDocument!.close();
  await new Promise(r => setTimeout(r, 150)); const height = Math.max(H, probe.contentDocument!.documentElement.scrollHeight); probe.remove();
  const pages = Math.ceil(height / H), total = pages * H;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${total}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" class="pdfroot" style="width:${W}px;background:#fff"><style>${style.replace(/</g, '&lt;')}</style>${body}</div></foreignObject></svg>`;
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Could not draw the document')); });
  const c = document.createElement('canvas'); c.width = W * SCALE; c.height = total * SCALE; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

const bytes = (s: string) => new TextEncoder().encode(s);
/** A minimal PDF: one JPEG per A4 page. */
export function pdfFromJpegs(pages: { data: Uint8Array; w: number; h: number }[]): Blob {
  const parts: Uint8Array[] = []; const offs: number[] = []; let len = 0;
  const put = (x: Uint8Array | string) => { const u = typeof x === 'string' ? bytes(x) : x; parts.push(u); len += u.length; };
  const obj = (n: number, body: () => void) => { offs[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n'); const n = pages.length;
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`));
  pages.forEach((p, i) => {
    const pg = 3 + i * 3, ct = pg + 1, im = pg + 2; const content = `q 595.28 0 0 841.89 0 0 cm /Im0 Do Q`;
    obj(pg, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
    obj(ct, () => put(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(im, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.data.length} >>\nstream\n`); put(p.data); put('\nendstream'); });
  });
  const xref = len; const total = 3 + n * 3;
  put(`xref\n0 ${total}\n0000000000 65535 f \n` + Array.from({ length: total - 1 }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join(''));
  put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

export async function docPdf(d: Doc, b: Business): Promise<Blob> {
  const c = await render(d, b); const pages: { data: Uint8Array; w: number; h: number }[] = []; const ph = H * SCALE;
  for (let y = 0; y < c.height; y += ph) {
    const s = document.createElement('canvas'); s.width = c.width; s.height = ph; const g = s.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height); g.drawImage(c, 0, y, c.width, ph, 0, 0, c.width, ph);
    const blob: Blob = await new Promise((res, rej) => s.toBlob(x => (x ? res(x) : rej(new Error('Could not make the PDF'))), 'image/jpeg', 0.92));
    pages.push({ data: new Uint8Array(await blob.arrayBuffer()), w: s.width, h: s.height });
  }
  return pdfFromJpegs(pages);
}
export const docFileName = (d: Doc, b: Business) => `${d.number} ${b.name}`.replace(/[^\w .-]+/g, '').trim().replace(/\s+/g, '-') + '.pdf';
export function saveBlob(blob: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

/** Email: on phones the share sheet attaches the PDF to the mail app. On computers the PDF is saved and the mail app opens with the message typed in, ready for the PDF to be attached. */
export async function emailDoc(d: Doc, b: Business, to?: string): Promise<'shared' | 'mailto'> {
  const pdf = await docPdf(d, b); const name = docFileName(d, b); const what = d.kind === 'quote' ? 'quote' : 'invoice';
  const subject = `${d.kind === 'quote' ? 'Proforma invoice' : 'Invoice'} ${d.number} from ${b.name}`;
  const text = `Dear ${d.customerName},\n\nPlease find attached ${what} ${d.number} from ${b.name}.\n\nThank you.${b.phone ? `\n${b.phone}` : ''}`;
  const file = new File([pdf], name, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: subject, text }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'shared'; } }
  saveBlob(pdf, name);
  location.href = `mailto:${encodeURIComponent(to ?? '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text + `\n\n(Attach the PDF ${name} that was just saved.)`)}`;
  return 'mailto';
}
