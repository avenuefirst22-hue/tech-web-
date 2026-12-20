// ─────────────────────────────────────────────────────────────
// Chunking. Every chunk keeps WHERE it came from, so a finding can cite it:
//   locator = { type: 'page' | 'sheet' | 'section' | 'table', page, label?, sheet?, rows?: [from, to] }
//   locatorText = human string used in citations, e.g. «ص 3», «ورقة BOQ، الصفوف 5–16», «قسم: 2. المواد»
// ─────────────────────────────────────────────────────────────
const MAX_CHARS = 700;

const place = (p) => {
  if (p.method === 'sheet') return { type: 'sheet', page: p.n, label: p.label, text: `ورقة «${p.label}»` };
  if (p.method === 'section') return { type: 'section', page: p.n, label: p.label, text: `قسم «${p.label}»` };
  if (p.method === 'ifc-inventory' || p.method === 'dxf-text') return { type: 'section', page: p.n, label: p.label, text: p.label };
  return { type: 'page', page: p.n, text: `ص ${p.n}` };
};

/** @param doc  { id, pages, tables }  @returns chunk[] */
export function chunkDocument(doc) {
  const out = []; let k = 0;
  const push = (text, locator, locatorText, extra = {}) => out.push({ id: `${doc.id}:${++k}`, docId: doc.id, text, locator, locatorText, ...extra });

  for (const p of doc.pages) {
    if (!p.text?.trim()) continue;
    const pl = place(p);
    let buf = [];
    let len = 0;
    const flush = () => { if (buf.length) push(buf.join('\n'), { type: pl.type, page: pl.page, label: pl.label }, pl.text, { method: p.method, confidence: p.confidence }); buf = []; len = 0; };
    for (const line of p.text.split('\n')) {
      if (len + line.length > MAX_CHARS && buf.length) flush();
      // a single very long line is split by sentence/length so no chunk explodes
      for (let i = 0; i < line.length; i += MAX_CHARS * 2) { buf.push(line.slice(i, i + MAX_CHARS * 2)); len += Math.min(line.length - i, MAX_CHARS * 2); }
    }
    flush();
  }

  // Tables get their own chunks: header row repeated, rows numbered (spreadsheet-style, 1-based, header = row 1).
  for (const t of doc.tables || []) {
    if (!t.rows?.length) continue;
    const header = t.rows[0];
    const where = t.sheet ? `ورقة «${t.sheet}»` : `جدول (ص ${t.page})`;
    for (let from = 0; from < t.rows.length; from += 12) {
      const slice = t.rows.slice(from, from + 12);
      const rows = from === 0 ? slice : [header, ...slice];
      const text = rows.map((r) => r.join(' | ')).join('\n');
      push(text, { type: 'table', page: t.page, sheet: t.sheet, tableId: t.id, rows: [from + 1, from + slice.length] }, `${where}، الصفوف ${from + 1}–${from + slice.length}`, { method: t.method, isTable: true });
    }
  }
  return out;
}
