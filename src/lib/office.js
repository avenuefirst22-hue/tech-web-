// ─────────────────────────────────────────────────────────────
// Export a deliverable to Word (.docx), Excel (.xlsx) or CAD (.dxf), and read
// text back from Word / Excel / DXF / CSV / TXT files the supervisor imports.
//
// * Everything runs in the browser. The Office files are written by hand as
//   OpenXML inside a zip (JSZip is the only dependency); no server involved.
// * DXF is written as R12 ASCII (AC1009), which every AutoCAD version opens.
//   DWG is a closed binary format: it can be neither written nor read here —
//   save as DXF from CAD to import. Old binary .doc/.xls are likewise unreadable.
// ─────────────────────────────────────────────────────────────
import JSZip from 'jszip';

// ── shared: a small Markdown model ───────────────────────────
const stripInline = (s) => String(s).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[(.+?)\]\(.+?\)/g, '$1');
const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isArabic = (s) => /[\u0600-\u06FF]/.test(s);

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

/** Markdown -> blocks: {t:'h',l,text} | {t:'li',text} | {t:'p',text} | {t:'table',rows:[[...]]} */
export function parseMd(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln.trim() || /^\s*(---|\*\*\*)\s*$/.test(ln)) continue;
    const h = /^(#{1,6})\s+(.*)$/.exec(ln);
    if (h) { out.push({ t: 'h', l: Math.min(h[1].length, 3), text: h[2].trim() }); continue; }
    if (ln.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const rows = [splitRow(ln)];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(splitRow(lines[i++]));
      i--;
      out.push({ t: 'table', rows });
      continue;
    }
    const li = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(ln);
    if (li) { out.push({ t: 'li', text: li[1].trim() }); continue; }
    out.push({ t: 'p', text: ln.trim() });
  }
  return out;
}

const put = (zip, path, data) => zip.file(path, data, { createFolders: false });

const download = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};

// ── Word (.docx) ─────────────────────────────────────────────
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

function runs(text, { bold = false, color = '', size = 0 } = {}) {
  // **bold** segments inside the text become bold runs.
  return String(text).split(/(\*\*.+?\*\*)/g).filter(Boolean).map((seg) => {
    const b = bold || /^\*\*.+\*\*$/.test(seg);
    const t = stripInline(seg);
    const rtl = isArabic(t);
    return `<w:r><w:rPr>${b ? '<w:b/><w:bCs/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}${size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : ''}${rtl ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  }).join('');
}
const para = (inner, style = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}<w:bidi/></w:pPr>${inner}</w:p>`;

function tableXml(rows) {
  const cols = Math.max(...rows.map((r) => r.length), 1);
  const w = Math.floor(9638 / cols);
  const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="9AA5B8"/>`).join('');
  const body = rows.map((r, ri) => `<w:tr>${Array.from({ length: cols }, (_, ci) => {
    const head = ri === 0;
    const txt = r[ci] ?? '';
    return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="1B2A49"/>' : ''}</w:tcPr>${para(txt ? runs(txt, { bold: head, color: head ? 'FFFFFF' : '', size: 20 }) : '')}</w:tc>`;
  }).join('')}</w:tr>`).join('');
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders></w:tblPr><w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${body}</w:tbl><w:p/>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="200"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="1B2A49"/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="1B2A49"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="9A7B2F"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style></w:styles>`;

/** Build a .docx Blob from a deliverable ({docNo, rev, title, project, markdown}). */
export async function toDocx(d) {
  const blocks = parseMd(d.markdown);
  const body = blocks.map((b) => {
    if (b.t === 'h') return para(runs(b.text), `Heading${b.l}`);
    if (b.t === 'li') return para(runs(`• ${b.text}`));
    if (b.t === 'table') return tableXml(b.rows);
    return para(runs(b.text));
  }).join('');
  const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/><w:bidi/></w:sectPr>';
  const zip = new JSZip();
  put(zip, '[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  put(zip, '_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  put(zip, 'docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(`${d.docNo} Rev ${d.rev}`)}</dc:title><dc:creator>AI Technical Office</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created></cp:coreProperties>`);
  put(zip, 'word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  put(zip, 'word/styles.xml', STYLES);
  put(zip, 'word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}${sect}</w:body></w:document>`);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
}

// ── Excel (.xlsx) ────────────────────────────────────────────
const colName = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const safeSheet = (name, used) => {
  let base = clean(name).replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 28) || 'Sheet';
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
};
const isNum = (s) => /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(s);

function sheetXml(rows, { widths = [], headerRow = true } = {}) {
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const data = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = `${colName(ci)}${ri + 1}`;
    const txt = stripInline(v ?? '');
    const head = headerRow && ri === 0;
    if (!head && isNum(txt)) return `<c r="${ref}" s="2"><v>${txt}</v></c>`;
    return `<c r="${ref}" t="inlineStr" s="${head ? 1 : 2}"><is><t xml:space="preserve">${esc(txt)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews>${cols}<sheetData>${data}</sheetData></worksheet>`;
}

const XL_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B2A49"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** Build a .xlsx Blob: a summary sheet, the full text, and one sheet per table in the deliverable. */
export async function toXlsx(d) {
  const blocks = parseMd(d.markdown);
  const used = new Set();
  const sheets = [];
  const add = (name, rows, widths) => sheets.push({ name: safeSheet(name, used), xml: sheetXml(rows, { widths }) });

  add('الملخص', [
    ['البند', 'القيمة'],
    ['رقم المستند', `${d.docNo}`], ['الإصدار', `Rev ${d.rev}`], ['العنوان', d.title || ''], ['المشروع', d.project || ''],
    ['تاريخ التصدير', new Date().toLocaleDateString('en-GB')],
    ['ملاحظة', 'مُصدَّر من المكتب الفني الذكي. راجع الأصل قبل الاعتماد.'],
  ], [22, 60]);

  add('النص', [['النوع', 'المحتوى'], ...blocks.filter((b) => b.t !== 'table').map((b) => [b.t === 'h' ? `عنوان ${b.l}` : b.t === 'li' ? 'بند' : 'فقرة', b.text])], [14, 100]);

  blocks.filter((b) => b.t === 'table').forEach((b, i) => {
    const cols = Math.max(...b.rows.map((r) => r.length));
    add(`جدول ${i + 1}`, b.rows, Array.from({ length: cols }, () => 28));
  });

  const zip = new JSZip();
  put(zip, '[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  put(zip, '_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  put(zip, 'xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  put(zip, 'xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  put(zip, 'xl/styles.xml', XL_STYLES);
  sheets.forEach((s, i) => put(zip, `xl/worksheets/sheet${i + 1}.xml`, s.xml));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
}

// ── CAD (.dxf, R12 ASCII) ────────────────────────────────────
// The deliverable becomes a drawing sheet: a title block, the text as TEXT
// entities and every table as a real line grid with cell text. Arabic is
// written with \U+XXXX escapes; how it shapes depends on the CAD font/version.
const dxfStr = (s) => clean(s).replace(/[^\x20-\x7E]/g, (c) => `\\U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

export function toDxf(d) {
  const ents = [];
  const pair = (code, val) => `${code}\n${val}`;
  const text = (x, y, h, s, layer = 'TEXT', right = false) => {
    if (!String(s).trim()) return;
    ents.push([pair(0, 'TEXT'), pair(8, layer), pair(10, x.toFixed(3)), pair(20, y.toFixed(3)), pair(30, '0.0'), pair(40, h), pair(1, dxfStr(s)),
      ...(right ? [pair(72, 2), pair(11, x.toFixed(3)), pair(21, y.toFixed(3)), pair(31, '0.0')] : [])].join('\n'));
  };
  const line = (x1, y1, x2, y2, layer) => ents.push([pair(0, 'LINE'), pair(8, layer), pair(10, x1.toFixed(3)), pair(20, y1.toFixed(3)), pair(30, '0.0'), pair(11, x2.toFixed(3)), pair(21, y2.toFixed(3)), pair(31, '0.0')].join('\n'));

  const W_ = 277, X0 = 10, XR = X0 + W_; // usable width, text is right-aligned at XR (Arabic reads right to left)
  let y = -12;
  const wrap = (s, width) => { // naive word wrap by character budget
    const words = stripInline(s).split(/\s+/); const out = []; let cur = '';
    for (const w of words) { if ((cur + ' ' + w).trim().length > width) { if (cur) out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
    if (cur) out.push(cur); return out;
  };

  text(XR - 4, y, 7, `${d.docNo}  Rev ${d.rev}`, 'TITLE', true); y -= 11;
  if (d.title) { text(XR - 4, y, 5, d.title, 'TITLE', true); y -= 8; }
  if (d.project) { text(XR - 4, y, 3.5, `Project: ${d.project}`, 'TITLE', true); y -= 7; }
  line(X0, y, XR, y, 'FRAME'); y -= 8;

  for (const b of parseMd(d.markdown)) {
    if (b.t === 'table') {
      const cols = Math.max(...b.rows.map((r) => r.length), 1);
      const cw = (W_ - 8) / cols, rh = 8, top = y;
      const chars = Math.max(4, Math.floor(cw / 2.1));
      b.rows.forEach((r, ri) => {
        for (let ci = 0; ci < cols; ci++) {
          const cx = XR - 4 - (ci + 1) * cw + cw; // first column is the rightmost (RTL)
          const cell = stripInline(r[ci] ?? ''); const t = cell.length > chars ? `${cell.slice(0, chars - 1)}…` : cell;
          text(cx - 1.5, y - 5.5, 2.6, t, ri === 0 ? 'TITLE' : 'TABLE', true);
        }
        y -= rh;
      });
      for (let r = 0; r <= b.rows.length; r++) line(XR - 4 - cols * cw, top - r * rh, XR - 4, top - r * rh, 'TABLE');
      for (let c = 0; c <= cols; c++) line(XR - 4 - c * cw, top, XR - 4 - c * cw, y, 'TABLE');
      y -= 6;
      continue;
    }
    const size = b.t === 'h' ? (b.l === 1 ? 5 : 4) : 3;
    const prefix = b.t === 'li' ? '- ' : '';
    if (b.t === 'h') y -= 3;
    for (const l of wrap(prefix + b.text, Math.floor(W_ / (size * 0.62)))) { text(XR - 4, y, size, l, b.t === 'h' ? 'TITLE' : 'TEXT', true); y -= size + 3.2; }
    if (b.t === 'h') y -= 1;
  }

  // frame sized to the content
  const bottom = y - 4, topY = 0;
  line(X0, topY, XR, topY, 'FRAME'); line(XR, topY, XR, bottom, 'FRAME'); line(XR, bottom, X0, bottom, 'FRAME'); line(X0, bottom, X0, topY, 'FRAME');
  text(XR - 4, bottom + 3, 2.5, 'Exported from AI Technical Office - review the original before approval', 'TEXT', true);

  const layer = (n, c) => `0\nLAYER\n2\n${n}\n70\n0\n62\n${c}\n6\nCONTINUOUS`;
  const dxf = [
    '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC',
    `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLTYPE\n70\n1\n0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0.0\n0\nENDTAB\n0\nTABLE\n2\nLAYER\n70\n4\n${[layer('FRAME', 7), layer('TITLE', 2), layer('TEXT', 7), layer('TABLE', 8)].join('\n')}\n0\nENDTAB\n0\nTABLE\n2\nSTYLE\n70\n1\n0\nSTYLE\n2\nSTANDARD\n70\n0\n40\n0.0\n41\n1.0\n50\n0.0\n71\n0\n42\n2.5\n3\narial.ttf\n4\n\n0\nENDTAB\n0\nENDSEC`,
    `0\nSECTION\n2\nENTITIES\n${ents.join('\n')}\n0\nENDSEC`,
    '0\nEOF',
  ].join('\n') + '\n';
  return new Blob([dxf], { type: 'application/dxf' });
}

// ── public: export a deliverable ─────────────────────────────
export const EXPORTS = {
  docx: { label: 'Word', ext: 'docx', make: toDocx },
  xlsx: { label: 'Excel', ext: 'xlsx', make: toXlsx },
  dxf: { label: 'CAD (DXF)', ext: 'dxf', make: async (d) => toDxf(d) },
};

export async function exportDeliverable(d, format) {
  const f = EXPORTS[format];
  download(await f.make(d), `${d.docNo}-Rev${d.rev}.${f.ext}`);
}

// ── import: read text out of Word / Excel / DXF / CSV / TXT ──
export const IMPORT_ACCEPT = '.docx,.xlsx,.xlsm,.dxf,.dwg,.step,.stp,.iges,.igs,.stl,.csv,.txt,.md';
const MAX_TEXT = 8000;
const BIG = 20 * 1024 * 1024; // read at most 20 MB of text from STEP/IGES
const cap = (s) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}\n… (اقتُطع النص)` : s);
const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const kids = (el, local) => [...el.getElementsByTagName('*')].filter((n) => n.localName === local);

async function readDocx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const f = zip.file('word/document.xml');
  if (!f) throw new Error('ملف Word غير صالح.');
  const doc = xml(await f.async('string'));
  const body = [...doc.getElementsByTagName('*')].find((n) => n.localName === 'body');
  const out = [];
  const ptext = (p) => kids(p, 't').map((t) => t.textContent).join('');
  for (const node of [...body.children]) {
    if (node.localName === 'p') { const t = ptext(node).trim(); if (t) out.push(t); }
    else if (node.localName === 'tbl') kids(node, 'tr').forEach((tr) => out.push(kids(tr, 'tc').map((tc) => kids(tc, 'p').map(ptext).join(' ').trim()).join(' | ')));
  }
  return out.join('\n');
}

async function readXlsx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const wbf = zip.file('xl/workbook.xml');
  if (!wbf) throw new Error('ملف Excel غير صالح.');
  const shared = zip.file('xl/sharedStrings.xml')
    ? kids(xml(await zip.file('xl/sharedStrings.xml').async('string')), 'si').map((si) => kids(si, 't').map((t) => t.textContent).join(''))
    : [];
  const rels = Object.fromEntries(kids(xml(await zip.file('xl/_rels/workbook.xml.rels').async('string')), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const out = [];
  for (const sh of kids(xml(await wbf.async('string')), 'sheet').slice(0, 6)) {
    const target = rels[sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id')];
    const path = target && `xl/${target.replace(/^\/?(xl\/)?/, '')}`;
    const sf = path && zip.file(path);
    if (!sf) continue;
    out.push(`## ورقة: ${sh.getAttribute('name')}`);
    const rows = kids(xml(await sf.async('string')), 'row').slice(0, 200);
    for (const r of rows) {
      const cells = kids(r, 'c').map((c) => {
        const t = c.getAttribute('t'); const v = kids(c, 'v')[0]?.textContent ?? '';
        if (t === 's') return shared[Number(v)] ?? '';
        if (t === 'inlineStr') return kids(c, 't').map((x) => x.textContent).join('');
        return v;
      });
      if (cells.some((x) => String(x).trim())) out.push(cells.join(' | '));
    }
  }
  return out.join('\n');
}

/** DXF (ASCII) -> a plain-text summary: layers, entity counts and every text string. */
export function readDxf(src) {
  const L = String(src).replace(/\r/g, '').split('\n');
  if (!/^\s*0\s*$/.test(L[0] || '') && !/SECTION/.test(src.slice(0, 200))) throw new Error('هذا ليس DXF نصياً (يُدعم DXF بصيغة ASCII فقط).');
  const counts = {}, layers = new Set(), texts = [];
  let type = '', inTables = false, cur = null;
  const dec = (s) => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\P/g, ' ').replace(/\{\\[^;}]*;|[{}]/g, '').replace(/\\[A-Za-z][^;]*;/g, '').trim();
  for (let i = 0; i + 1 < L.length; i += 2) {
    const code = L[i].trim(); const val = (L[i + 1] ?? '').trim();
    if (code === '0') {
      if (cur?.text) texts.push(dec(cur.text));
      cur = null; type = val;
      if (val === 'SECTION') inTables = false;
      if (!['SECTION', 'ENDSEC', 'EOF', 'TABLE', 'ENDTAB', 'LAYER', 'LTYPE', 'STYLE', 'VPORT', 'UCS', 'APPID', 'VIEW', 'DIMSTYLE', 'BLOCK_RECORD'].includes(val)) counts[val] = (counts[val] || 0) + 1;
      if (['TEXT', 'MTEXT', 'ATTRIB', 'ATTDEF'].includes(val)) cur = { text: '' };
    } else if (code === '2' && type === 'LAYER') layers.add(val);
    else if (cur && (code === '1' || code === '3')) cur.text += code === '3' ? val : (cur.text ? '' : '') + val;
  }
  if (cur?.text) texts.push(dec(cur.text));
  void inTables;
  const out = [];
  if (layers.size) out.push(`الطبقات (${layers.size}): ${[...layers].slice(0, 40).join('، ')}`);
  const cs = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}: ${v}`).join('، ');
  if (cs) out.push(`الكيانات: ${cs}`);
  const uniq = [...new Set(texts.filter(Boolean))];
  if (uniq.length) out.push(`النصوص في الرسم (${uniq.length}):\n${uniq.slice(0, 150).join('\n')}`);
  else out.push('لا توجد نصوص مكتوبة في هذا الرسم.');
  return out.join('\n');
}


// ── other CAD formats: DWG (version only), STEP, IGES, STL ───
const DWG_VERSIONS = { AC1006: 'R10', AC1009: 'R11/R12', AC1012: 'R13', AC1014: 'R14', AC1015: 'AutoCAD 2000', AC1018: 'AutoCAD 2004', AC1021: 'AutoCAD 2007', AC1024: 'AutoCAD 2010', AC1027: 'AutoCAD 2013', AC1032: 'AutoCAD 2018 وما بعده (2018–2027)' };

/** DWG is closed and binary: only the version stamp can be read. The file is still kept as a document. */
function readDwg(buf) {
  const tag = new TextDecoder('ascii').decode(new Uint8Array(buf, 0, 6));
  if (!/^AC\d{4}$/.test(tag)) throw new Error('ليس ملف DWG صالحاً.');
  return `ملف AutoCAD DWG — الإصدار: ${DWG_VERSIONS[tag] || tag}.\nصيغة DWG مغلقة، فلا يمكن قراءة محتوى الرسم هنا؛ يُسجَّل الملف كمستند وارد فقط. لقراءة النصوص والطبقات احفظه من CAD بصيغة DXF (أي إصدار).`;
}

function readStep(src) {
  const grab = (re) => (re.exec(src) || [])[1]?.replace(/\s+/g, ' ').trim();
  const out = ['ملف STEP (نموذج ثلاثي الأبعاد).'];
  const desc = grab(/FILE_DESCRIPTION\s*\(\s*\(\s*'([^']*)'/i); if (desc) out.push(`الوصف: ${desc}`);
  const name = grab(/FILE_NAME\s*\(\s*'([^']*)'/i); if (name) out.push(`الاسم: ${name}`);
  const schema = grab(/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i); if (schema) out.push(`المخطط: ${schema}`);
  const products = [...new Set([...src.matchAll(/#\d+\s*=\s*PRODUCT\s*\(\s*'([^']*)'\s*,\s*'([^']*)'/gi)].map((m) => m[2] || m[1]).filter(Boolean))].slice(0, 40);
  if (products.length) out.push(`المنتجات/المكونات (${products.length}): ${products.join('، ')}`);
  const counts = {};
  for (const m of src.matchAll(/^#\d+\s*=\s*([A-Z_0-9]+)\s*\(/gim)) counts[m[1]] = (counts[m[1]] || 0) + 1;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  out.push(`عدد الكيانات: ${total}. الأكثر تكراراً: ${Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join('، ')}`);
  return out.join('\n');
}

const IGES_TYPES = { 100: 'قوس', 102: 'منحنى مركب', 110: 'خط', 116: 'نقطة', 126: 'B-spline', 128: 'سطح B-spline', 142: 'منحنى على سطح', 144: 'سطح مقصوص', 186: 'جسم', 308: 'تعريف كتلة', 314: 'لون', 406: 'خاصية', 408: 'نسخة كتلة' };
function readIges(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const start = lines.filter((l) => l[72] === 'S').map((l) => l.slice(0, 72).trim()).filter(Boolean);
  const counts = {};
  lines.filter((l) => l[72] === 'D').forEach((l, i) => { if (i % 2 === 0) { const t = parseInt(l.slice(0, 8), 10); if (t) counts[t] = (counts[t] || 0) + 1; } });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const out = ['ملف IGES (تبادل هندسي).'];
  if (start.length) out.push(`البداية: ${start.join(' ').slice(0, 300)}`);
  out.push(`عدد الكيانات: ${total}. ${Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => `${IGES_TYPES[t] || `نوع ${t}`}: ${n}`).join('، ')}`);
  return out.join('\n');
}

function readStl(buf) {
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf, 0, Math.min(buf.byteLength, 256));
  const head = new TextDecoder('ascii').decode(bytes);
  const bin = buf.byteLength >= 84 && buf.byteLength === 84 + 50 * dv.getUint32(80, true);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const see = (x, y, z) => [x, y, z].forEach((v, k) => { if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; });
  let tris = 0, name = '';
  if (bin) {
    tris = dv.getUint32(80, true);
    name = new TextDecoder('ascii').decode(new Uint8Array(buf, 0, 80)).replace(/[^\x20-\x7E]/g, '').trim();
    for (let i = 0; i < tris; i++) { const o = 84 + i * 50 + 12; for (let v = 0; v < 3; v++) see(dv.getFloat32(o + v * 12, true), dv.getFloat32(o + v * 12 + 4, true), dv.getFloat32(o + v * 12 + 8, true)); }
  } else if (/^\s*solid/i.test(head)) {
    const txt = new TextDecoder('utf-8').decode(buf);
    name = (/^\s*solid\s+(.*)$/im.exec(txt) || [])[1]?.trim() || '';
    for (const m of txt.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)) see(+m[1], +m[2], +m[3]);
    tris = (txt.match(/facet\s+normal/gi) || []).length;
  } else throw new Error('ملف STL غير صالح.');
  if (!tris) throw new Error('لا توجد مثلثات في ملف STL.');
  const f = (n) => Number(n.toFixed(3));
  return `ملف STL (شبكة مثلثات ${bin ? 'ثنائي' : 'نصي'}).${name ? `\nالاسم: ${name}` : ''}\nعدد المثلثات: ${tris}.\nالأبعاد الإجمالية (بوحدة الملف، غالباً مم): ${f(max[0] - min[0])} × ${f(max[1] - min[1])} × ${f(max[2] - min[2])}.\nملاحظة: STL لا يحمل وحدات ولا نصوصاً ولا طبقات.`;
}

const EXT = (n) => (/\.([a-z0-9]+)$/i.exec(n || '') || [])[1]?.toLowerCase() || '';
const UNREADABLE = {
  doc: 'صيغة .doc القديمة غير مدعومة للقراءة. احفظ الملف بصيغة .docx وأعد الرفع.',
  xls: 'صيغة .xls القديمة غير مدعومة للقراءة. احفظ الملف بصيغة .xlsx وأعد الرفع.',
};

/** Returns { text, note }. `text` is '' when the file type isn't readable; `note` explains. Never throws. */
export async function extractText(file) {
  const ext = EXT(file.name);
  if (file.size > 60 * 1024 * 1024) return { text: '', note: 'الملف أكبر من 60 ميجابايت — يُسجَّل كمستند دون قراءة محتواه.', warn: true };
  if (UNREADABLE[ext]) return { text: '', note: UNREADABLE[ext], warn: true };
  try {
    let text = '';
    if (ext === 'docx') text = await readDocx(await file.arrayBuffer());
    else if (ext === 'xlsx' || ext === 'xlsm') text = await readXlsx(await file.arrayBuffer());
    else if (ext === 'dxf') text = readDxf(await file.text());
    else if (ext === 'dwg') text = readDwg(await file.arrayBuffer());
    else if (['step', 'stp'].includes(ext)) text = readStep(await file.slice(0, BIG).text());
    else if (['iges', 'igs'].includes(ext)) text = readIges(await file.slice(0, BIG).text());
    else if (ext === 'stl') text = readStl(await file.arrayBuffer());
    else if (['csv', 'txt', 'md'].includes(ext)) text = (await file.text()).replace(/\r/g, '');
    else return { text: '', note: '' };
    text = cap(text.trim());
    return text ? { text, note: `تم استخراج ${text.length} حرفاً من الملف` } : { text: '', note: 'لم يُعثر على نص في الملف.', warn: true };
  } catch (e) {
    return { text: '', note: `تعذرت قراءة الملف: ${e.message}`, warn: true };
  }
}
