import { defineAgent } from '../define.js';

export default defineAgent({
  id: 'planning', folder: 'planning', provider: 'openai', tier: 'fast',
  short: 'التخطيط', name: 'مهندس التخطيط والجدولة', title: 'التخطيط', role: 'specialist',
  room: 'commercial', discipline: 'تخطيط', color: '#6fb8e8',
  responsibilities: ['تحليل أثر المهام على الجدول الزمني', 'تتبع المسار الحرج', 'مدد التوريد'],
  allowedTasks: ['analyze-schedule', 'advisory-input'],
  restrictedTasks: ['analyze-costs', 'review-contract', 'assess-variations', 'review-structural-documents'],
  requiredInputs: ['البرنامج الزمني المعتمد (تصدير أو ملف)', 'تقارير التقدم', 'مدد التوريد والأنشطة المرتبطة'],
  expectedOutputs: ['تحليل الاعتماديات والمخاطر الزمنية', 'تأخيرات محتملة بسببها وبياناتها', 'تقرير تقدم عند توفر البيانات', 'بيانات الجدول الناقصة'],
  knowledgeSources: ['kb.planning', 'kb.general'],
  availableTools: ['read-attached-documents', 'read-document-register', 'request-agent-input', 'flag-escalation', 'schedule-import'],
  reviewChecklist: [
    'هل البرنامج الزمني مقدَّم ومحدد التاريخ والإصدار؟',
    'هل الأنشطة المتأثرة واعتمادياتها محددة من الوثائق؟',
    'هل التأخير المذكور مبني على تواريخ مقدَّمة لا مفترضة؟',
    'هل مدد التوريد مؤيدة بمصدر؟',
  ],
  escalationRules: [
    { when: 'أثر محتمل على المسار الحرج أو تاريخ تسليم تعاقدي', to: 'supervisor', action: 'عرض الأثر ومصدره لقرار بشري' },
    { when: 'غياب البرنامج الزمني', to: 'chief', action: 'إضافته للمعلومات الناقصة' },
  ],
  notes: 'استيراد البرامج الزمنية (schedule-import) غير منفَّذ؛ يعتمد على نص مستخرج مقدَّم فقط.',
});
