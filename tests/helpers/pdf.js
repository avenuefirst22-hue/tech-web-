// Minimal PDF writer for TESTS ONLY (fictional documents). Supports Helvetica text at x/y positions
// and full-page JPEG images (DCTDecode) to simulate scanned pages. Not a general PDF library.
const esc = (s) => String(s).replace(/[\\()]/g, '\\$&');

/**
 * @param pages  [{ texts: [{ x, y, size?, text }], image?: Uint8Array(JPEG), imageSize?: {w,h} }]
 */
export function makePdf(pages) {
  const objs = []; // 1-based; each entry is a Buffer-able string/bytes chunk list
  const add = (...parts) => { objs.push(parts); return objs.length; };
  const catalog = add('<< /Type /Catalog /Pages 2 0 R >>');
  const pagesObj = add(''); // placeholder, filled below
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids = [];
  for (const p of pages) {
    let xobj = '';
    let content = '';
    if (p.image) {
      const { w, h } = p.imageSize;
      const img = add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.image.length} >>\nstream\n`, p.image, '\nendstream');
      xobj = `/XObject << /Im0 ${img} 0 R >>`;
      content += `q 595 0 0 842 0 0 cm /Im0 Do Q\n`;
    }
    for (const t of p.texts || []) content += `BT /F1 ${t.size || 12} Tf ${t.x} ${t.y} Td (${esc(t.text)}) Tj ET\n`;
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const page = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> ${xobj} >> /Contents ${c} 0 R >>`);
    kids.push(`${page} 0 R`);
  }
  objs[pagesObj - 1] = [`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`];

  const chunks = []; let len = 0; const offsets = [];
  const push = (x) => { const b = typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x); chunks.push(b); len += b.length; };
  push('%PDF-1.4\n');
  objs.forEach((parts, i) => { offsets.push(len); push(`${i + 1} 0 obj\n`); parts.forEach(push); push('\nendobj\n'); });
  const xref = len;
  push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`);
  offsets.forEach((o) => push(`${String(o).padStart(10, '0')} 00000 n \n`));
  push(`trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Uint8Array(Buffer.concat(chunks));
}

/** A table drawn as positioned text: rows × columns at fixed x positions. */
export function tableTexts({ x0 = 60, y0 = 700, colW = 110, rowH = 18, rows }) {
  const out = [];
  rows.forEach((row, r) => row.forEach((cell, c) => out.push({ x: x0 + c * colW, y: y0 - r * rowH, size: 10, text: String(cell) })));
  return out;
}
