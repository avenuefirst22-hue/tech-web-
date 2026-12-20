// Plain text, Markdown and CSV.
const decode = (bytes) => {
  // UTF-8 (with/without BOM); falls back to windows-1256 (common for Arabic Excel CSV exports)
  const u8 = new Uint8Array(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^\uFEFF/, ''); } catch { /* fall through */ }
  try { return new TextDecoder('windows-1256').decode(u8); } catch { return new TextDecoder().decode(u8); }
};

export function parseCsv(text, delimiter) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const d = delimiter || ([',', ';', '\t'].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0]);
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === d) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

export function processText(bytes) {
  const text = decode(bytes).replace(/\r/g, '').trim();
  const warnings = text ? [] : [{ code: 'empty-file', severity: 'error', message: 'الملف فارغ.' }];
  return { pages: text ? [{ n: 1, text, method: 'text' }] : [], tables: [], warnings, pageCount: text ? 1 : 0 };
}

export function processCsv(bytes) {
  const text = decode(bytes);
  const rows = parseCsv(text);
  const warnings = [];
  if (!rows.length) return { pages: [], tables: [], warnings: [{ code: 'empty-file', severity: 'error', message: 'ملف CSV فارغ.' }], pageCount: 0 };
  const width = Math.max(...rows.map((r) => r.length));
  if (rows.some((r) => r.length !== width)) warnings.push({ code: 'ragged-rows', severity: 'warn', message: 'عدد الأعمدة غير متسق بين الصفوف — قد يكون الفاصل أو علامات الاقتباس غير صحيحة.' });
  return { pages: [{ n: 1, label: 'CSV', text: rows.map((r) => r.join(' | ')).join('\n'), method: 'sheet' }], tables: [{ id: 'csv-1', page: 1, sheet: 'CSV', method: 'csv', rows }], warnings, pageCount: 1 };
}
