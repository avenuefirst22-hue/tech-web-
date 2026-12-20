// ─────────────────────────────────────────────────────────────
// Document intelligence — shared vocabulary (Phase 3).
// Pure data, no I/O. Everything else in src/documents/ builds on this.
// ─────────────────────────────────────────────────────────────

/** Engineering disciplines. Each one owns a knowledge COLLECTION (config/knowledge.js id). */
export const DISCIPLINES = [
  { id: 'architectural', kb: 'kb.architectural', name: 'معماري' },
  { id: 'structural', kb: 'kb.structural', name: 'إنشائي' },
  { id: 'mep', kb: 'kb.mep', name: 'ميكانيكا وكهرباء' },
  { id: 'bim', kb: 'kb.bim', name: 'BIM' },
  { id: 'quantities', kb: 'kb.quantities', name: 'كميات' },
  { id: 'cost', kb: 'kb.cost', name: 'تكاليف' },
  { id: 'planning', kb: 'kb.planning', name: 'تخطيط' },
  { id: 'contracts', kb: 'kb.contracts', name: 'عقود' },
  { id: 'procurement', kb: 'kb.procurement', name: 'مشتريات' },
  { id: 'qaqc', kb: 'kb.qaqc', name: 'جودة' },
  { id: 'governance', kb: 'kb.governance', name: 'حوكمة' },
  { id: 'documents', kb: 'kb.documents', name: 'وثائق' },
  { id: 'general', kb: 'kb.general', name: 'عام' },
];
export const disciplineById = Object.fromEntries(DISCIPLINES.map((d) => [d.id, d]));
export const collectionOf = (disciplineId) => disciplineById[disciplineId]?.kb || 'kb.general';

export const DOC_TYPES = [
  { id: 'drawing', name: 'مخطط' },
  { id: 'specification', name: 'مواصفات فنية' },
  { id: 'boq', name: 'جدول كميات (BOQ)' },
  { id: 'report', name: 'تقرير هندسي' },
  { id: 'submittal', name: 'طلب اعتماد (Submittal)' },
  { id: 'contract', name: 'عقد / ملحق' },
  { id: 'rfi', name: 'طلب استيضاح (RFI)' },
  { id: 'schedule', name: 'برنامج زمني' },
  { id: 'calculation', name: 'مذكرة حسابية' },
  { id: 'transmittal', name: 'خطاب إحالة' },
  { id: 'correspondence', name: 'مراسلات' },
  { id: 'image', name: 'صورة' },
  { id: 'other', name: 'أخرى' },
];
export const docTypeById = Object.fromEntries(DOC_TYPES.map((d) => [d.id, d]));

/** Same vocabulary as config/knowledge.js approvalStatuses. */
export const APPROVAL = ['draft', 'for-review', 'approved', 'superseded', 'unknown'];

/**
 * Processing status of one document.
 *   queued → processing → ready | partial | needs-ocr | needs-external-parser | unsupported | failed
 * `partial` = something was read but warnings say it is incomplete. Nothing is ever "ready" silently.
 */
export const STATUS = {
  queued: 'بانتظار المعالجة',
  processing: 'قيد المعالجة',
  ready: 'جاهز',
  partial: 'مقروء جزئياً',
  'needs-ocr': 'يحتاج OCR',
  'needs-external-parser': 'يحتاج محلل خارجي',
  unsupported: 'نوع غير مدعوم',
  failed: 'فشلت المعالجة',
};

/**
 * Supported file types and how each is handled. This table is the single source of truth
 * for the UI and docs; a type listed as 'extension-point' is NOT parsed by this build.
 */
export const FILE_TYPES = {
  pdf: { name: 'PDF', handler: 'pdf', support: 'full', note: 'نص PDF + جداول بالتخمين الهندسي؛ الممسوح ضوئياً عبر OCR إن توفرت صورة JPEG مضمَّنة' },
  png: { name: 'PNG', handler: 'image', support: 'full', note: 'OCR + فحص الجودة' },
  jpg: { name: 'JPG', handler: 'image', support: 'full', note: 'OCR + فحص الجودة' },
  jpeg: { name: 'JPG', handler: 'image', support: 'full', note: 'OCR + فحص الجودة' },
  docx: { name: 'Word', handler: 'docx', support: 'full', note: 'فقرات وعناوين وجداول' },
  xlsx: { name: 'Excel', handler: 'xlsx', support: 'full', note: 'الأوراق والخلايا والصيغ (القيم المخزنة فقط)' },
  xlsm: { name: 'Excel', handler: 'xlsx', support: 'full', note: 'الماكرو لا يُنفَّذ' },
  csv: { name: 'CSV', handler: 'csv', support: 'full', note: 'جدول' },
  txt: { name: 'نص', handler: 'text', support: 'full' },
  md: { name: 'نص', handler: 'text', support: 'full' },
  ifc: { name: 'IFC', handler: 'ifc', support: 'partial', note: 'جرد عناصر النموذج من رأس الملف والكيانات؛ لا هندسة ولا كميات' },
  dxf: { name: 'DXF', handler: 'cad-text', support: 'partial', note: 'طبقات وكيانات ونصوص؛ لا قياس' },
  dwg: { name: 'DWG', handler: 'external', support: 'extension-point', note: 'يتطلب محللاً خارجياً (مثل ODA/Autodesk APS)' },
  rvt: { name: 'RVT', handler: 'external', support: 'extension-point', note: 'يتطلب Autodesk Platform Services أو ما يعادله' },
};
export const extOf = (name) => (String(name).match(/\.([A-Za-z0-9]+)$/)?.[1] || '').toLowerCase();

/** Upload limits (validated again server-side when storage is added in Phase 5). */
export const LIMITS = { maxBytes: 50 * 1024 * 1024, maxPages: 400 };

/** Lowercase, strip Arabic diacritics/tatweel, unify letter variants. Used by search, classification and comparison. */
export const normalize = (s) => String(s ?? '')
  .toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)) // Arabic-Indic digits → ASCII
  .replace(/[^\p{L}\p{N}\s.\-_/]/gu, ' ')
  .replace(/\s+/g, ' ').trim();

/** Search tokens: normalised words, with a leading Arabic definite article removed. */
export const tokens = (s) => normalize(s).split(/[\s/_]+/).map((w) => w.replace(/^ال(?=\p{L}{3,})/u, '')).filter((w) => w.length > 1);
