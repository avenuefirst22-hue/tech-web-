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
];
