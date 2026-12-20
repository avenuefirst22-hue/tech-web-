// ─────────────────────────────────────────────────────────────
// Service types the office can perform. Add more by copying an entry.
//   primary / supporting   agent ids (agents.js)
//   deliverable            name of the issued document
//   prefix                 document code prefix → <PROJECT>-TEC-<prefix>-0001 Rev A
//   assignments            capability each agent performs for this service (src/agents/capabilities.js);
//                          the agent must be allowed it in its own profile or the work is refused
//   requiredInputs         documents the Chief expects; missing ones are flagged in the plan
//   acceptance             acceptance criteria shown in the request preview & deliverable
//   standards              placeholder reference standards (EDIT to your real ones)
// To add simulated content for a new service, see
// src/engine/executors/simulatedContent.js (falls back to generic text).
// ─────────────────────────────────────────────────────────────

export const services = [
  {
    id: 'drawing-review',
    name: 'مراجعة المخططات',
    short: 'مراجعة مخططات',
    primary: 'arch',
    supporting: ['struct', 'mep', 'bim'],
    deliverable: 'تقرير مراجعة المخططات',
    prefix: 'DRR',
    assignments: { arch: 'review-architectural-drawings', struct: 'review-structural-documents', mep: 'review-mep-documents', bim: 'coordinate-models' },
    requiredInputs: ['مجموعة المخططات المعمارية', 'مجموعة المخططات الإنشائية', 'مخططات MEP', 'المواصفات الفنية للمشروع'],
    standards: ['الكود المصري (مرجع مبدئي)', 'شروط العقد FIDIC'],
    acceptance: [
      'مطابقة المخططات لمتطلبات العقد والمواصفات',
      'خلو المخططات من التعارضات بين التخصصات',
      'مطابقة التفاصيل الإنشائية والمعمارية للكودات المرجعية',
      'تحديد الملاحظات مع الإجراء المطلوب لكل منها',
    ],
  },
  {
    id: 'material-submittal',
    name: 'اعتماد المواد (Material Submittal)',
    short: 'اعتماد مواد',
    primary: 'struct',
    supporting: ['qaqc', 'procurement', 'arch'],
    deliverable: 'تقرير اعتماد المواد',
    prefix: 'MAT',
    assignments: { struct: 'review-material-submittal', qaqc: 'prepare-inspection-checklists', procurement: 'review-material-requirements', arch: 'check-finishes-circulation' },
    requiredInputs: ['نموذج طلب اعتماد المادة (Material Submittal)', 'كتالوج المادة / بيانات المورد', 'شهادات الاختبار والمطابقة', 'المواصفة الفنية للمادة في المشروع'],
    standards: ['الكود المصري (مرجع مبدئي)', 'مواصفات المشروع'],
    acceptance: [
      'مطابقة المادة المقترحة للمواصفات الفنية للمشروع',
      'وجود شهادات الاختبار والمطابقة من جهة معتمدة',
      'اعتماد المورد ضمن قائمة الموردين المعتمدة',
      'مدة التوريد متوافقة مع الجدول الزمني',
    ],
  },
  // ── Phase 3 document-intelligence services ────────────────────
  // Same engine, same 12 stages, same human approval. What differs is who works and what they must be given.
  // None of these may state a quantity, dimension or code requirement that is not in a supplied document.
  {
    id: 'boq-review',
    name: 'مراجعة جدول الكميات (BOQ)',
    short: 'مراجعة BOQ',
    primary: 'qs',
    supporting: ['cost', 'qaqc'],
    deliverable: 'تقرير مراجعة جدول الكميات',
    prefix: 'BQR',
    assignments: { qs: 'review-boq', cost: 'analyze-costs', qaqc: 'technical-review' },
    requiredInputs: ['ملف جدول الكميات (Excel/CSV)', 'المواصفات الفنية', 'المخططات المرجعية', 'الأسعار المعتمدة (إن وُجدت)'],
    standards: ['طريقة القياس المعتمدة للمشروع (تُحدَّد)'],
    acceptance: ['تحديد البنود ذات الوحدات أو الكميات غير المتسقة', 'تحديد البنود الناقصة مقارنةً بالمواصفات', 'عدم افتراض أي كمية أو سعر غير موجود في المستندات'],
  },
  {
    id: 'quantity-takeoff',
    name: 'حصر الكميات (Quantity Takeoff)',
    short: 'حصر كميات',
    primary: 'qs',
    supporting: ['arch', 'struct'],
    deliverable: 'ورقة حصر الكميات',
    prefix: 'QTO',
    assignments: { qs: 'extract-quantities', arch: 'review-architectural-drawings', struct: 'review-structural-documents' },
    requiredInputs: ['المخططات بأبعاد مقروءة', 'جداول الأبواب/الشبابيك/التشطيبات', 'المواصفات الفنية', 'طريقة القياس المعتمدة'],
    standards: ['طريقة القياس المعتمدة للمشروع (تُحدَّد)'],
    acceptance: ['كل كمية مرتبطة بمستند وصفحة/جدول مصدر', 'الأبعاد غير المقروءة تُسجَّل كنقص لا كقيمة', 'الافتراضات والاستبعادات معلنة'],
  },
  {
    id: 'rfi-analysis',
    name: 'تحليل طلب استيضاح (RFI)',
    short: 'تحليل RFI',
    primary: 'arch',
    supporting: ['struct', 'mep', 'contracts'],
    deliverable: 'تقرير تحليل طلب الاستيضاح',
    prefix: 'RFA',
    assignments: { arch: 'review-architectural-drawings', struct: 'check-structural-consistency', mep: 'review-mep-documents', contracts: 'review-contract' },
    requiredInputs: ['نص طلب الاستيضاح', 'المخططات والمواصفات ذات الصلة', 'أي مراسلات سابقة'],
    standards: ['شروط العقد (إن قُدِّمت)'],
    acceptance: ['تحديد المسألة الدقيقة وعناصرها', 'ربط كل نقطة بمرجعها من المستندات', 'تحديد ما يحتاج قراراً بشرياً أو تفسيراً تعاقدياً'],
  },
  {
    id: 'spec-review',
    name: 'مراجعة المواصفات الفنية',
    short: 'مراجعة مواصفات',
    primary: 'qaqc',
    supporting: ['governance', 'procurement', 'arch'],
    deliverable: 'تقرير مراجعة المواصفات الفنية',
    prefix: 'SPR',
    assignments: { qaqc: 'technical-review', governance: 'check-standards', procurement: 'review-material-requirements', arch: 'review-architectural-drawings' },
    requiredInputs: ['ملف المواصفات الفنية', 'المخططات ذات الصلة', 'الكودات/المعايير المعتمدة للمشروع'],
    standards: ['الكودات المعتمدة (تُقدَّم مع المشروع)'],
    acceptance: ['تحديد التعارض أو الغموض داخل المواصفات', 'عدم الاستشهاد بأي كود غير مقدَّم', 'تحديد المتطلبات الناقصة لإمكانية التنفيذ والاعتماد'],
  },
  {
    id: 'revision-comparison',
    name: 'مقارنة مراجعات المستندات',
    short: 'مقارنة مراجعات',
    primary: 'doccontrol',
    supporting: ['arch', 'struct', 'qaqc'],
    deliverable: 'تقرير مقارنة المراجعات',
    prefix: 'RVC',
    assignments: { doccontrol: 'track-revisions', arch: 'review-architectural-drawings', struct: 'review-structural-documents', qaqc: 'technical-review' },
    requiredInputs: ['المراجعة القديمة', 'المراجعة الجديدة', 'سجل المراجعات (إن وُجد)'],
    standards: [],
    acceptance: ['تحديد كل تغيير مع موضعه', 'تحديد التغييرات التي تحتاج مراجعة هندسية', 'الإبلاغ عن أي صفحات غير مقروءة لم تُقارَن'],
  },
];
