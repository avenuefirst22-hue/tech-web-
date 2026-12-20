import { defineAgent } from '../define.js';

export default defineAgent({
  id: 'qs', folder: 'quantity-surveyor', provider: 'openai', tier: 'fast',
  short: 'الكميات', name: 'مهندس الكميات', title: 'حصر الكميات (BOQ)', role: 'specialist',
  room: 'commercial', discipline: 'كميات', color: '#d9a066',
  responsibilities: ['حصر الكميات من المخططات', 'مطابقة البنود مع جدول الكميات', 'تحديد الفروقات'],
  allowedTasks: ['review-boq', 'extract-quantities', 'advisory-input'],
  restrictedTasks: ['analyze-costs', 'review-contract', 'review-structural-documents', 'review-architectural-drawings'],
  requiredInputs: ['جدول الكميات (BOQ) بصيغة قابلة للقراءة', 'المخططات المرجعية للحصر', 'طريقة القياس المعتمدة للمشروع'],
  expectedOutputs: ['مراجعة جدول الكميات', 'فروقات الكميات مع مصدر كل منها', 'افتراضات القياس', 'الكميات التي لا يمكن حصرها لغياب الوثائق'],
  knowledgeSources: ['kb.quantities', 'kb.general'],
  availableTools: ['read-attached-documents', 'read-document-register', 'request-agent-input', 'flag-escalation', 'parse-boq-spreadsheet', 'compare-tabular-data'],
  reviewChecklist: [
    'هل جدول الكميات المقدَّم قابل للقراءة ومكتمل الأعمدة (بند، وحدة، كمية)؟',
    'هل لكل فرق كمية مصدر محدد (بندان، وثيقتان)؟',
    'هل افتراضات القياس مكتوبة؟',
    'هل هناك بنود بلا وحدة أو بوحدات غير متسقة؟',
  ],
  escalationRules: [
    { when: 'كمية لا يمكن حصرها لغياب المخطط أو الجدول', to: 'chief', action: 'إضافتها للمعلومات الناقصة' },
    { when: 'فرق كمية جوهري له أثر مالي', to: 'cost', action: 'إبلاغ مراقب التكاليف وإحالته للمشرف' },
  ],
  notes: 'تحليل Excel الآلي (parse-boq-spreadsheet) غير منفَّذ؛ يعتمد الوكيل على نص الجدول المستخرج من الملف المرفق إن وُجد.',
});
