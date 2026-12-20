// ─────────────────────────────────────────────────────────────
// PDF processor (pdfjs-dist). Works in Node and in the browser.
//   • text layer per page, with the page number preserved;
//   • tables: detected from text POSITIONS (rows that split into the same number
//     of well-separated columns). A heuristic — each table is labelled
//     method:'layout-heuristic' and may be wrong on complex layouts;
//   • scanned pages (no usable text layer): the page's embedded image is decoded
//     by pdfjs and handed to the OCR engine. If no OCR engine is available the
//     page is flagged needs-ocr — it is never silently treated as empty text.
// ─────────────────────────────────────────────────────────────
import { LIMITS } from '../types.js';
import { rgbaToPng } from './png.js';

let pdfjsPromise; let workerSrc = null;
/** Browser only: the bundler gives the app the worker URL (see documents/library.js). Node needs nothing. */
export function configurePdfWorker(src) { workerSrc = src; }
const loadPdfjs = () => (pdfjsPromise ||= import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => { if (workerSrc) m.GlobalWorkerOptions.workerSrc = workerSrc; return m; }));

const MIN_TEXT_CHARS = 25;   // below this a page is treated as having no text layer
const COL_GAP = 14;          // horizontal gap (pt) that starts a new table cell

function linesOf(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !String(it.str).trim()) continue;
    const x = it.transform[4]; const y = it.transform[5];
    let row = rows.find((r) => Math.abs(r.y - y) <= 2.5);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, w: it.width || 0, s: String(it.str) });
  }
  rows.sort((a, b) => b.y - a.y); // top of page first
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x);
    const cells = [];
    let prevEnd = null;
    for (const p of r.parts) {
      if (prevEnd !== null && p.x - prevEnd <= COL_GAP && cells.length) cells[cells.length - 1].s += (p.x - prevEnd > 1 ? ' ' : '') + p.s;
      else cells.push({ x: p.x, s: p.s });
      prevEnd = p.x + p.w;
    }
    return { y: r.y, cells };
  });
}

/** Rows that split into the same (≥2) number of cells, ≥3 in a row, form a table. */
export function detectTables(lines, page) {
  const tables = []; let run = [];
  const flush = () => {
    if (run.length >= 3) tables.push({ id: `p${page}-t${tables.length + 1}`, page, method: 'layout-heuristic', rows: run.map((l) => l.cells.map((c) => c.s.trim())) });
    run = [];
  };
  for (const l of lines) {
    const n = l.cells.length;
    if (n >= 2 && (!run.length || run[0].cells.length === n)) run.push(l); else { flush(); if (n >= 2) run.push(l); }
  }
  flush();
  return tables;
}

async function pageImagePng(pdfjs, page) {
  const ops = await page.getOperatorList();
  const { OPS } = pdfjs;
  let best = null;
  for (let i = 0; i < ops.fnArray.length; i++) {
    if (ops.fnArray[i] !== OPS.paintImageXObject && ops.fnArray[i] !== OPS.paintInlineImageXObject) continue;
    const arg = ops.argsArray[i][0];
    const img = typeof arg === 'string'
      ? await new Promise((res) => { const t = setTimeout(() => res(null), 4000); page.objs.get(arg, (o) => { clearTimeout(t); res(o); }); })
      : arg;
    if (img?.data && img.width && img.height && (!best || img.width * img.height > best.width * best.height)) best = img;
  }
  if (!best) return null;
  // pdfjs gives RGB (kind 2) or RGBA (kind 3) or 1-bpp gray (kind 1)
  const { width, height, data, kind } = best;
  let rgba;
  if (kind === 3) rgba = data;
  else {
    rgba = new Uint8ClampedArray(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      if (kind === 2) { rgba[p * 4] = data[p * 3]; rgba[p * 4 + 1] = data[p * 3 + 1]; rgba[p * 4 + 2] = data[p * 3 + 2]; }
      else { const bit = (data[p >> 3] >> (7 - (p & 7))) & 1; const v = bit ? 255 : 0; rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = v; }
      rgba[p * 4 + 3] = 255;
    }
  }
  return { png: await rgbaToPng(rgba, width, height), width, height };
}

/**
 * @param bytes Uint8Array
 * @param opts  { ocr?: OcrEngine, maxPages? }
 * @returns { pages, tables, warnings, pageCount }
 */
export async function processPdf(bytes, { ocr = null, maxPages = LIMITS.maxPages } = {}) {
  const pdfjs = await loadPdfjs();
  const warnings = []; const pages = []; const tables = [];
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  } catch (e) {
    const encrypted = /password/i.test(e?.message || e?.name || '');
    return { pages: [], tables: [], warnings: [{ code: encrypted ? 'encrypted' : 'unreadable-pdf', severity: 'error', message: encrypted ? 'ملف PDF محمي بكلمة مرور — لم تُقرأ أي صفحة.' : `تعذرت قراءة ملف PDF: ${e.message}` }], pageCount: 0, failed: true };
  }
  const total = doc.numPages;
  if (total > maxPages) warnings.push({ code: 'page-limit', severity: 'warn', message: `الملف ${total} صفحة؛ قُرئت أول ${maxPages} فقط.` });

  for (let n = 1; n <= Math.min(total, maxPages); n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const lines = linesOf(content.items);
    const pageTables = detectTables(lines, n);
    const text = lines.map((l) => l.cells.map((c) => c.s.trim()).join(l.cells.length > 1 ? ' | ' : ' ')).join('\n').trim();

    if (text.replace(/\s/g, '').length >= MIN_TEXT_CHARS) {
      pages.push({ n, text, method: 'text-layer' });
      tables.push(...pageTables);
      continue;
    }

    // No usable text layer → scanned page.
    const img = await pageImagePng(pdfjs, page).catch(() => null);
    if (!img) {
      pages.push({ n, text, method: 'none', unreadable: true });
      warnings.push({ code: 'no-text-no-image', severity: 'error', page: n, message: `الصفحة ${n}: لا طبقة نصية ولا صورة قابلة للاستخراج — غير مقروءة.` });
      continue;
    }
    if (!ocr) {
      pages.push({ n, text, method: 'none', needsOcr: true });
      warnings.push({ code: 'needs-ocr', severity: 'warn', page: n, message: `الصفحة ${n} ممسوحة ضوئياً ولم يتوفر محرك OCR — لم يُستخرج نص.` });
      continue;
    }
    try {
      const r = await ocr.recognize(img.png);
      pages.push({ n, text: r.text.trim(), method: 'ocr', confidence: r.confidence, ocrWords: r.words?.length });
      if (r.confidence < 60) warnings.push({ code: 'low-ocr-confidence', severity: 'warn', page: n, message: `الصفحة ${n}: ثقة OCR منخفضة (${Math.round(r.confidence)}%) — راجع النص يدوياً قبل الاعتماد عليه.` });
      if (!r.text.trim()) warnings.push({ code: 'ocr-empty', severity: 'error', page: n, message: `الصفحة ${n}: لم يُستخرج أي نص بالـOCR.` });
    } catch (e) {
      pages.push({ n, text: '', method: 'none', needsOcr: true });
      warnings.push({ code: 'ocr-failed', severity: 'error', page: n, message: `الصفحة ${n}: فشل OCR (${e.message}).` });
    }
  }
  await doc.destroy?.();
  return { pages, tables, warnings, pageCount: total };
}
