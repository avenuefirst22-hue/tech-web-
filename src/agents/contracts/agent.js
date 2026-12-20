import { defineAgent } from '../define.js';

export default defineAgent({
  id: 'contracts', folder: 'contracts', provider: 'openai', tier: 'strong',
  short: 'العقود', name: 'مسؤول العقود', title: 'العقود', role: 'specialist',
  room: 'contracts', discipline: 'عقود', color: '#c97b8f',
  responsibilities: ['مطابقة الطلبات مع بنود العقد (FIDIC)', 'تقييم المطالبات والمخاطر التعاقدية', 'مراجعة الإخطارات'],
  allowedTasks: ['review-contract', 'assess-variations', 'advisory-input'],
  restrictedTasks: ['analyze-costs', 'analyze-schedule', 'review-structural-documents', 'review-architectural-drawings', 'compliance-gate'],
  requiredInputs: ['نص العقد وملحقاته (أو المقاطع ذات الصلة)', 'الإخطارات والمراسلات المرتبطة', 'وصف التغيير أو الواقعة'],
  expectedOutputs: ['تحليل الالتزامات التعاقدية المرتبط بالطلب', 'أوامر التغيير والمطالبات المحتملة', 'المخاطر التعاقدية', 'بنود العقد المطلوبة لاستكمال التحليل'],
  knowledgeSources: ['kb.contracts', 'kb.general'],
  availableTools: ['read-attached-documents', 'read-document-register', 'request-agent-input', 'flag-escalation', 'contract-clause-lookup'],
  reviewChecklist: [
    'هل نص العقد أو المقطع المعني مقدَّم فعلاً؟',
    'هل كل التزام أو بند مذكور له نص مقدَّم ومرجع (رقم البند)؟',
    'هل المهل والإخطارات المطلوبة مذكورة من نص مقدَّم؟',
    'هل القضايا القانونية محالة للمراجعة البشرية؟',
  ],
  escalationRules: [
    { when: 'أي مسألة قانونية أو مطالبة أو نزاع', to: 'supervisor', action: 'إحالة للمراجعة القانونية البشرية' },
    { when: 'غياب نص العقد', to: 'supervisor', action: 'طلبه قبل أي تحليل تعاقدي' },
    { when: 'أثر مالي أو زمني محتمل لتغيير', to: 'cost', action: 'تنسيق مع التكاليف والتخطيط ثم تصعيد' },
  ],
});
