// Word (.docx) → sections (split at headings) + tables. DOCX has no fixed pages, so the citable
// locator is the SECTION (heading text), not a page number. Macros/embedded objects are ignored.
import JSZip from 'jszip';

const unxml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const runText = (xml) => unxml([...String(xml).matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)].map((m) => (m[1] !== undefined ? m[1] : ' ')).join(''));

export async function processDocx(bytes) {
  const warnings = [];
  let xml;
  try { xml = await (await JSZip.loadAsync(bytes)).file('word/document.xml')?.async('string'); } catch (e) {
    return { pages: [], tables: [], warnings: [{ code: 'unreadable-docx', severity: 'error', message: `ملف Word تالف أو غير صالح: ${e.message}` }], failed: true };
  }
  if (!xml) return { pages: [], tables: [], warnings: [{ code: 'unreadable-docx', severity: 'error', message: 'لا يحتوي الملف على مستند Word صالح.' }], failed: true };

  const tables = [];
  // swap each table for a marker so paragraphs stay in reading order
  const body = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (t) => {
    const rows = [...t.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map((r) => [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => runText(c[0]).trim()));
    tables.push({ rows });
    return `<TBL ${tables.length - 1}/>`;
  });

  const sections = [{ label: 'مقدمة', lines: [] }];
  for (const m of body.matchAll(/<w:p\b[\s\S]*?<\/w:p>|<TBL (\d+)\/>/g)) {
    if (m[1] !== undefined) { const t = tables[Number(m[1])]; sections.at(-1).lines.push(t.rows.map((r) => r.join(' | ')).join('\n')); t.section = sections.length; continue; }
    const text = runText(m[0]).trim();
    if (!text) continue;
    const heading = /<w:pStyle w:val="(?:Heading|heading|Title|عنوان)[^"]*"/.test(m[0]);
    if (heading) sections.push({ label: text, lines: [text] }); else sections.at(-1).lines.push(text);
  }
  const pages = sections.filter((s) => s.lines.length).map((s, i) => ({ n: i + 1, label: s.label, text: s.lines.join('\n'), method: 'section' }));
  const outTables = tables.map((t, i) => ({ id: `d-t${i + 1}`, page: t.section ?? 1, method: 'docx-table', rows: t.rows }));
  if (!pages.length) warnings.push({ code: 'empty-docx', severity: 'error', message: 'لم يُعثر على نص في مستند Word.' });
  if (/<w:drawing>|<w:pict>/.test(xml)) warnings.push({ code: 'embedded-images', severity: 'info', message: 'يحتوي المستند على صور/رسوم مضمَّنة لم تُحلَّل.' });
  return { pages, tables: outTables, warnings, pageCount: pages.length };
}
