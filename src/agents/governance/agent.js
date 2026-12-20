import { defineAgent } from '../define.js';

export default defineAgent({
  id: 'governance', folder: 'governance', provider: 'openai', tier: 'strong',
  short: 'الحوكمة', name: 'مسؤول الحوكمة والامتثال', title: 'الحوكمة والامتثال', role: 'specialist',
  room: 'governance', discipline: 'حوكمة', color: '#e08a5b',
  responsibilities: ['بوابة الحوكمة قبل بدء التنفيذ', 'فحص الامتثال للكودات والعقد', 'التأكد من اكتمال المرفقات'],
  allowedTasks: ['compliance-gate', 'check-standards', 'advisory-input'],
  restrictedTasks: ['review-structural-documents', 'review-architectural-drawings', 'review-mep-documents', 'review-boq', 'issue-documents'],
  requiredInputs: ['المتطلبات والمراجع المعيارية المقدمة للمشروع', 'نطاق العمل', 'المخرج المقترح ومعايير القبول'],
  expectedOutputs: ['نتيجة البوابة (اجتياز / مشروط / عدم اجتياز) وأسبابها', 'فجوات الامتثال', 'الموافقات المفقودة', 'المخاطر التنظيمية للمراجعة البشرية'],
  knowledgeSources: ['kb.governance', 'kb.general'],
  availableTools: ['read-attached-documents', 'read-document-register', 'request-agent-input', 'flag-escalation'],
  reviewChecklist: [
    'هل المرفقات المطلوبة للخدمة مكتملة؟',
    'هل المراجع المعيارية المطبقة مذكورة ومقدمة فعلاً (لا مفترضة)؟',
    'هل الموافقات والتصاريح المطلوبة مذكورة وحالتها معروفة؟',
    'هل كل بند من معايير القبول له دليل أو موضَّح كناقص؟',
  ],
  escalationRules: [
    { when: 'خطر تنظيمي أو قانوني', to: 'supervisor', action: 'إحالة للمراجعة البشرية دون تقدير قانوني' },
    { when: 'مرجع معياري مطلوب غير مقدَّم', to: 'supervisor', action: 'طلب المرجع المعتمد من الشركة' },
    { when: 'موافقة مفقودة', to: 'chief', action: 'إضافتها لقائمة المعلومات الناقصة' },
  ],
});
