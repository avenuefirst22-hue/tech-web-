// ─────────────────────────────────────────────────────────────
// Tool registry. `availableTools` in an agent profile lists ids from here.
// `status` is deliberately honest:
//   live     — works today in this build
//   planned  — declared so profiles are ready, but NOT implemented yet:
//              the agent cannot use it and must say so instead of pretending.
// ─────────────────────────────────────────────────────────────

export const tools = {
  'read-attached-documents': { label: 'قراءة المرفقات (صور/PDF/نص مستخرج)', status: 'live' },
  'read-document-register': { label: 'قراءة سجل الوثائق (بيانات وصفية)', status: 'live' },
  'request-agent-input': { label: 'طلب معلومة من وكيل آخر (تعاون مسجَّل)', status: 'live' },
  'flag-escalation': { label: 'تصعيد قرار إلى المشرف الفني', status: 'live' },
  'search-knowledge-base': { label: 'البحث في قاعدة معرفة التخصص', status: 'planned' },
  'parse-boq-spreadsheet': { label: 'تحليل جدول كميات Excel آلياً', status: 'planned' },
  'compare-tabular-data': { label: 'مقارنة جداول (عروض/كميات)', status: 'planned' },
  'clash-detection': { label: 'كشف التعارض من نموذج BIM', status: 'planned' },
  'schedule-import': { label: 'استيراد برنامج زمني (P6/MSP)', status: 'planned' },
  'contract-clause-lookup': { label: 'استرجاع بنود عقد مُدخَل', status: 'planned' },
};
