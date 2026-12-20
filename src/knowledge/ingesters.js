// ─────────────────────────────────────────────────────────────
// Ingester registry — how a file becomes { metadata, chunks }.
//
// STATUS per kind is honest:
//   available  — the browser can already extract text (src/lib/office.js: docx,
//                xlsx, dxf and plain text are read when attached to a request)
//   planned    — declared so the architecture is ready, NOT implemented:
//                PDF text layers, scanned documents (OCR) and spec/code
//                parsing need a backend job (see docs/KNOWLEDGE.md).
// Calling a planned ingester throws, so nothing silently pretends to ingest.
// ─────────────────────────────────────────────────────────────

export const ingesters = {
  pdf:         { label: 'PDF (طبقة نصية)',          status: 'planned', note: 'خدمة خلفية لاستخراج النص والصفحات (page locator)' },
  scanned:     { label: 'مستندات ممسوحة (OCR)',      status: 'planned', note: 'OCR بعد موافقة على المزوّد؛ تُوسَم الثقة كمنخفضة' },
  specification: { label: 'مواصفات فنية',            status: 'planned', note: 'تقسيم بحسب البنود/الأقسام مع حفظ رقم البند' },
  code:        { label: 'كودات هندسية',              status: 'planned', note: 'تُدخَل نصوص معتمدة من الشركة فقط — لا يُفترض أي كود' },
  'boq-xlsx':  { label: 'جداول كميات Excel',         status: 'available', note: 'استخراج الورقة/الخلية متاح عبر src/lib/office.js' },
  procedure:   { label: 'إجراءات المشروع',            status: 'planned', note: 'Word/PDF بنفس مسار الاستخراج' },
  template:    { label: 'نماذج معتمدة',               status: 'planned', note: 'مع رقم الإصدار وحالة الاعتماد' },
};

/** Throws for planned kinds; returns the ingester description for available ones. */
export function ingesterFor(kind) {
  const i = ingesters[kind];
  if (!i) throw new Error(`نوع مستند غير معروف: ${kind}`);
  if (i.status !== 'available') throw new Error(`استيراد «${i.label}» غير مُنفَّذ بعد: ${i.note}`);
  return i;
}
