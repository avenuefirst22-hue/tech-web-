// ─────────────────────────────────────────────────────────────
// CAD / BIM files.
//   REAL here:   IFC (text STEP) → model inventory (schema, entity counts, storeys/names).
//                DXF (text)      → layers, entity counts, TEXT/MTEXT strings.
//   EXTENSION POINT: DWG and RVT are binary/proprietary. Nothing is parsed unless an external
//                parser is REGISTERED (registerExternalParser) — until then the document is
//                recorded with status `needs-external-parser` and the agents are told no model
//                or drawing content was read. We never guess content from the file name.
// None of these produce measurements or quantities.
// ─────────────────────────────────────────────────────────────
const parsers = new Map();

/** @param ext 'dwg'|'rvt'|'ifc'|'dxf'  @param fn async (bytes, {name}) => { pages, tables?, warnings?, summary? }  */
export function registerExternalParser(ext, fn) { parsers.set(ext, fn); }
export function unregisterExternalParser(ext) { parsers.delete(ext); }
export const hasExternalParser = (ext) => parsers.has(ext);

export async function processExternal(ext, bytes, ctx) {
  const fn = parsers.get(ext);
  if (!fn) {
    return {
      pages: [], tables: [], pageCount: 0, needsExternalParser: true,
      warnings: [{ code: 'needs-external-parser', severity: 'error', message: `ملفات ${ext.toUpperCase()} تتطلب محللاً خارجياً غير مُهيَّأ — لم تُقرأ أي بيانات من النموذج/المخطط.` }],
    };
  }
  const r = await fn(bytes, ctx);
  return { tables: [], warnings: [], pageCount: r.pages?.length || 0, ...r, warnings: [...(r.warnings || []), { code: 'external-parser', severity: 'info', message: `قُرئ بواسطة محلل خارجي مسجَّل (${ext}).` }] };
}

const dec = (bytes) => new TextDecoder('utf-8').decode(new Uint8Array(bytes));

export function processIfc(bytes) {
  const text = dec(bytes);
  if (!/^ISO-10303-21/.test(text.trimStart())) {
    return { pages: [], tables: [], pageCount: 0, failed: true, warnings: [{ code: 'bad-ifc', severity: 'error', message: 'الملف ليس IFC نصياً صالحاً (ISO-10303-21). صيغ IFCZIP/IFCXML غير مدعومة.' }] };
  }
  const schema = text.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i)?.[1] || 'غير معروف';
  const counts = {};
  for (const m of text.matchAll(/^#\d+\s*=\s*(IFC[A-Z0-9]+)\s*\(/gim)) counts[m[1].toUpperCase()] = (counts[m[1].toUpperCase()] || 0) + 1;
  const named = (type) => [...text.matchAll(new RegExp(`^#\\d+\\s*=\\s*${type}\\s*\\([^,]*,[^,]*,\\s*'([^']*)'`, 'gim'))].map((m) => m[1]).filter(Boolean);
  const storeys = named('IFCBUILDINGSTOREY');
  const rows = [['نوع الكيان', 'العدد'], ...Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [k, String(v)])];
  const lines = [`IFC schema: ${schema}`, `عدد الكيانات: ${Object.values(counts).reduce((s, n) => s + n, 0)}`, storeys.length ? `الأدوار: ${storeys.join('، ')}` : 'لا أدوار مسمّاة', ...rows.slice(1).map((r) => `${r[0]}: ${r[1]}`)];
  return {
    pages: [{ n: 1, label: 'جرد النموذج', text: lines.join('\n'), method: 'ifc-inventory' }],
    tables: [{ id: 'ifc-1', page: 1, method: 'ifc-inventory', rows }], pageCount: 1,
    warnings: [{ code: 'inventory-only', severity: 'info', message: 'المقروء جرد عناصر النموذج فقط؛ لا هندسة ولا كميات ولا كشف تعارضات.' }],
  };
}

export function processDxf(bytes) {
  const lines = dec(bytes).split(/\r?\n/).map((l) => l.trim());
  const layers = new Set(); const entities = {}; const texts = [];
  let inEntities = false;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i]; const val = lines[i + 1];
    if (code === '2' && val === 'ENTITIES') inEntities = true;
    if (code === '0' && val === 'ENDSEC') inEntities = false;
    if (code === '0' && inEntities) entities[val] = (entities[val] || 0) + 1;
    if (code === '8' && val) layers.add(val);
    if (code === '1' && val && inEntities) texts.push(val);
  }
  if (!Object.keys(entities).length) return { pages: [], tables: [], pageCount: 0, failed: true, warnings: [{ code: 'bad-dxf', severity: 'error', message: 'لم يُعثر على كيانات في ملف DXF (قد يكون DXF ثنائياً أو تالفاً).' }] };
  const out = [`الطبقات (${layers.size}): ${[...layers].slice(0, 60).join('، ')}`, ...Object.entries(entities).map(([k, v]) => `${k}: ${v}`), ...(texts.length ? ['النصوص:', ...texts.slice(0, 400)] : [])];
  return {
    pages: [{ n: 1, label: 'محتوى DXF', text: out.join('\n'), method: 'dxf-text' }],
    tables: [{ id: 'dxf-1', page: 1, method: 'dxf-text', rows: [['الكيان', 'العدد'], ...Object.entries(entities).map(([k, v]) => [k, String(v)])] }], pageCount: 1,
    warnings: [{ code: 'inventory-only', severity: 'info', message: 'المقروء طبقات وكيانات ونصوص فقط؛ لا أبعاد ولا مساحات مستخرجة.' }, ...(texts.length ? [] : [{ code: 'no-text', severity: 'warn', message: 'لا نصوص في الرسم.' }])],
  };
}
