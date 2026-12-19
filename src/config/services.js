// Service types the office can perform. Add more by copying an entry.
//   primary / supporting   agent ids (agents.js)
//   deliverable            name of the issued document
//   prefix                 document code prefix → <PROJECT>-TEC-<prefix>-0001 Rev A
//   acceptance             acceptance criteria shown in the request preview & deliverable
//   standards              placeholder reference standards (EDIT to your real ones)
// To add simulated content for a new service, see
// src/engine/executors/simulatedContent.js (falls back to generic text).

export const services = [
  {
    id: 'drawing-review',
    name: 'مراجعة المخططات',
    short: 'مراجعة مخططات',
    primary: 'arch',
    supporting: ['struct', 'mep', 'bim'],
    deliverable: 'تقرير مراجعة المخططات',
    prefix: 'DRR',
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
    standards: ['الكود المصري (مرجع مبدئي)', 'مواصفات المشروع'],
    acceptance: [
      'مطابقة المادة المقترحة للمواصفات الفنية للمشروع',
      'وجود شهادات الاختبار والمطابقة من جهة معتمدة',
      'اعتماد المورد ضمن قائمة الموردين المعتمدة',
      'مدة التوريد متوافقة مع الجدول الزمني',
    ],
  },
];
