// Agents (placeholder roster of 13). Replace freely.
//   id            stable key used by services.js / workflow.js
//   provider      'openai' (implemented) | 'anthropic' (stub) — which model family runs this agent
//   tier          'strong' | 'fast' → mapped to a concrete model in .env (OPENAI_MODEL_STRONG / _FAST)
//   model         optional per-agent override of the tier's model name
//   short         short label shown above the avatar in 3D
//   room          id from rooms.js — the room that holds this agent's desk
//   discipline    free text, used for filtering / display
//   color         avatar + accent color
//   responsibilities  shown on the agent card
//   instructions  PLACEHOLDER system prompt — the real ClaudeExecutor sends
//                 this to the model. Fill in with your office procedures.
// `role: 'orchestrator'` marks the Chief (receives requests, assigns work).

export const agents = [
  {
    id: 'chief', provider: 'openai', tier: 'fast', short: 'كبير الفنيين', name: 'كبير الفنيين', role: 'orchestrator', title: 'الوكيل الفني الرئيسي',
    room: 'command', discipline: 'إدارة', color: '#c9a24b',
    responsibilities: ['استلام الطلبات وتحديد النطاق', 'توزيع المهام على المتخصصين', 'متابعة سير العمل وتصعيد القرارات للمشرف الفني'],
    instructions: 'TODO: تعليمات الوكيل الرئيسي (أولويات، قواعد التصعيد، صيغة تقارير الحالة).',
  },
  {
    id: 'doccontrol', provider: 'openai', tier: 'fast', short: 'مراقب الوثائق', name: 'مراقب الوثائق', role: 'specialist', title: 'مراقبة الوثائق',
    room: 'documents', discipline: 'وثائق', color: '#8d9db3',
    responsibilities: ['استرجاع المخططات والمواصفات من المكتبة', 'ترقيم المستندات وأكواد المراجعات', 'إصدار المخرجات المعتمدة'],
    instructions: 'TODO: نظام الترقيم، قواعد الأرشفة، مصفوفة التوزيع.',
  },
  {
    id: 'governance', provider: 'openai', tier: 'strong', short: 'الحوكمة', name: 'مسؤول الحوكمة والامتثال', role: 'specialist', title: 'الحوكمة والامتثال',
    room: 'governance', discipline: 'حوكمة', color: '#e08a5b',
    responsibilities: ['بوابة الحوكمة قبل بدء التنفيذ', 'فحص الامتثال للكودات والعقد', 'التأكد من اكتمال المرفقات'],
    instructions: 'TODO: قائمة فحص الامتثال، المراجع الكودية، حدود الصلاحيات.',
  },
  {
    id: 'arch', provider: 'openai', tier: 'strong', short: 'المعماري', name: 'المهندس المعماري', role: 'specialist', title: 'العمارة',
    room: 'architecture', discipline: 'معماري', color: '#e2b04a',
    responsibilities: ['مراجعة المخططات المعمارية', 'التحقق من التشطيبات والمواد المعمارية', 'التنسيق مع الواجهات'],
    instructions: 'TODO: معايير المراجعة المعمارية.',
  },
  {
    id: 'struct', provider: 'openai', tier: 'strong', short: 'الإنشائي', name: 'المهندس الإنشائي', role: 'specialist', title: 'الإنشاءات',
    room: 'structural', discipline: 'إنشائي', color: '#5aa7d6',
    responsibilities: ['مراجعة المخططات الإنشائية والحسابات', 'اعتماد مواد الخرسانة والحديد', 'مراجعة تفاصيل التسليح'],
    instructions: 'TODO: الأحمال، الكودات الإنشائية، حدود القبول.',
  },
  {
    id: 'mep', provider: 'openai', tier: 'strong', short: 'MEP', name: 'مهندس الميكانيكا والكهرباء', role: 'specialist', title: 'MEP',
    room: 'mep', discipline: 'MEP', color: '#52c0a6',
    responsibilities: ['مراجعة مخططات MEP', 'التحقق من توافق المعدات والمواد', 'فحص التعارضات مع الإنشائي'],
    instructions: 'TODO: معايير التصميم الميكانيكي والكهربائي.',
  },
  {
    id: 'bim', provider: 'openai', tier: 'fast', short: 'منسق BIM', name: 'منسق BIM', role: 'specialist', title: 'تنسيق BIM',
    room: 'architecture', discipline: 'BIM', color: '#b48be0',
    responsibilities: ['كشف التعارضات بين التخصصات', 'متابعة النموذج الموحد', 'تقارير التنسيق'],
    instructions: 'TODO: قواعد نمذجة المعلومات وتقارير التعارض.',
  },
  {
    id: 'qs', provider: 'openai', tier: 'fast', short: 'الكميات', name: 'مهندس الكميات', role: 'specialist', title: 'حصر الكميات (BOQ)',
    room: 'commercial', discipline: 'كميات', color: '#d9a066',
    responsibilities: ['حصر الكميات من المخططات', 'مطابقة البنود مع جدول الكميات', 'تحديد الفروقات'],
    instructions: 'TODO: طرق القياس وقواعد البنود.',
  },
  {
    id: 'cost', provider: 'openai', tier: 'fast', short: 'التكاليف', name: 'مراقب التكاليف', role: 'specialist', title: 'التحكم في التكاليف',
    room: 'commercial', discipline: 'تكاليف', color: '#7fc27a',
    responsibilities: ['تقدير الأثر المالي', 'مقارنة الأسعار بالميزانية', 'متابعة الانحرافات'],
    instructions: 'TODO: قواعد التسعير والميزانية.',
  },
  {
    id: 'planning', provider: 'openai', tier: 'fast', short: 'التخطيط', name: 'مهندس التخطيط والجدولة', role: 'specialist', title: 'التخطيط',
    room: 'commercial', discipline: 'تخطيط', color: '#6fb8e8',
    responsibilities: ['تحليل أثر المهام على الجدول الزمني', 'تتبع المسار الحرج', 'مدد التوريد'],
    instructions: 'TODO: برنامج الجدول الزمني ومعايير التحديث.',
  },
  {
    id: 'contracts', provider: 'openai', tier: 'strong', short: 'العقود', name: 'مسؤول العقود', role: 'specialist', title: 'العقود',
    room: 'contracts', discipline: 'عقود', color: '#c97b8f',
    responsibilities: ['مطابقة الطلبات مع بنود العقد (FIDIC)', 'تقييم المطالبات والمخاطر التعاقدية', 'مراجعة الإخطارات'],
    instructions: 'TODO: بنود العقد وقواعد الإخطار.',
  },
  {
    id: 'procurement', provider: 'openai', tier: 'fast', short: 'المشتريات', name: 'مسؤول المشتريات', role: 'specialist', title: 'المشتريات',
    room: 'contracts', discipline: 'مشتريات', color: '#a2b86a',
    responsibilities: ['التحقق من الموردين المعتمدين', 'مدد التوريد والبدائل', 'مطابقة عروض الأسعار'],
    instructions: 'TODO: قائمة الموردين المعتمدين وسياسة الشراء.',
  },
  {
    id: 'qaqc', provider: 'openai', tier: 'strong', short: 'الجودة QA/QC', name: 'مهندس الجودة QA/QC', role: 'specialist', title: 'ضمان الجودة',
    room: 'governance', discipline: 'جودة', color: '#e5786a',
    responsibilities: ['المراجعة الفنية للمخرجات', 'مطابقة معايير القبول', 'تسجيل الملاحظات والمراجعات'],
    instructions: 'TODO: قوائم الفحص ومعايير القبول.',
  },
];
