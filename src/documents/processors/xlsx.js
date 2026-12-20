// Excel (.xlsx/.xlsm) → one page + one table per worksheet. Reads STORED values (what Excel last
// calculated) and records formulas separately; it never recalculates, and it never runs macros.
import JSZip from 'jszip';

const MAX_ROWS = 5000;
const unxml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const textOf = (xml) => [...String(xml).matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join('');

export async function processXlsx(bytes) {
  const warnings = [];
  let zip;
  try { zip = await JSZip.loadAsync(bytes); } catch (e) {
    return { pages: [], tables: [], warnings: [{ code: 'unreadable-xlsx', severity: 'error', message: `ملف Excel تالف أو غير صالح: ${e.message}` }], failed: true };
  }
  const wb = await zip.file('xl/workbook.xml')?.async('string');
  if (!wb) return { pages: [], tables: [], warnings: [{ code: 'unreadable-xlsx', severity: 'error', message: 'لا يحتوي الملف على مصنف Excel صالح.' }], failed: true };
  const rels = await zip.file('xl/_rels/workbook.xml.rels')?.async('string') || '';
  const relTarget = Object.fromEntries([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = m[0].match(/\bId="([^"]+)"/)?.[1]; const tg = m[0].match(/\bTarget="([^"]+)"/)?.[1];
    return [id, tg];
  }));
  const shared = [...((await zip.file('xl/sharedStrings.xml')?.async('string')) || '').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: unxml(m[0].match(/\bname="([^"]*)"/)?.[1] || ''), rid: m[0].match(/\br:id="([^"]+)"/)?.[1],
    hidden: /\bstate="(hidden|veryHidden)"/.test(m[0]),
  }));

  const pages = []; const tables = []; const formulas = [];
  for (const [i, sh] of sheets.entries()) {
    const target = relTarget[sh.rid] || `worksheets/sheet${i + 1}.xml`;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.?\/?/, '')}`;
    const xml = await zip.file(path)?.async('string');
    if (!xml) { warnings.push({ code: 'sheet-missing', severity: 'warn', message: `تعذرت قراءة الورقة «${sh.name}».` }); continue; }
    const rows = [];
    let truncated = false;
    for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= MAX_ROWS) { truncated = true; break; }
      const cells = [];
      for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1]; const inner = cm[2] || '';
        const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1]; if (!ref) continue;
        const type = attrs.match(/\bt="(\w+)"/)?.[1];
        const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        const f = inner.match(/<f\b[^>]*>([\s\S]*?)<\/f>/)?.[1];
        let val = '';
        if (type === 's') val = shared[Number(v)] ?? '';
        else if (type === 'inlineStr') val = textOf(inner);
        else if (type === 'str' || type === 'b' || type === 'e') val = unxml(v ?? '');
        else val = v ?? '';
        if (type === 'e') warnings.push({ code: 'cell-error', severity: 'warn', message: `خلية بها خطأ في «${sh.name}»!${ref}: ${val}` });
        if (f) formulas.push({ sheet: sh.name, cell: ref, formula: unxml(f), value: val });
        cells[colIndex(ref)] = val;
      }
      if (cells.some((c) => c !== undefined && String(c).trim() !== '')) rows.push(Array.from(cells, (c) => (c === undefined ? '' : String(c))));
    }
    if (truncated) warnings.push({ code: 'rows-truncated', severity: 'warn', message: `الورقة «${sh.name}» تتجاوز ${MAX_ROWS} صفاً؛ قُرئ أولها فقط.` });
    if (sh.hidden) warnings.push({ code: 'hidden-sheet', severity: 'info', message: `الورقة «${sh.name}» مخفية في المصنف.` });
    pages.push({ n: i + 1, label: sh.name, text: rows.map((r) => r.join(' | ')).join('\n'), method: 'sheet', hidden: sh.hidden });
    if (rows.length) tables.push({ id: `s${i + 1}`, sheet: sh.name, page: i + 1, method: 'sheet', rows });
  }
  if (formulas.length) warnings.push({ code: 'formulas-not-recalculated', severity: 'info', message: `${formulas.length} صيغة: القيم المقروءة هي المخزَّنة في الملف ولم تُعَد حسابها.` });
  if (!pages.some((p) => p.text.trim())) warnings.push({ code: 'empty-workbook', severity: 'error', message: 'المصنف لا يحتوي على بيانات مقروءة.' });
  return { pages, tables, warnings, formulas, pageCount: pages.length };
}
