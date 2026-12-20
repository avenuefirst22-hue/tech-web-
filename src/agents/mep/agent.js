import { defineAgent } from '../define.js';

// LIMITATION: Mechanical and Electrical are ONE agent today (the placeholder
// roster has a single MEP engineer). They are different disciplines in real
// offices. To split later (needs the supervisor's approval to change the roster):
//   1. copy this folder to src/agents/mechanical/ and src/agents/electrical/,
//   2. give each its own id/room/instructions/allowedTasks and kb.mep.mechanical /
//      kb.mep.electrical (reserved in config/knowledge.js),
//   3. register both in src/agents/index.js and replace 'mep' in services.js,
//   4. add aliases in src/engine/addressing.js.
// Nothing else needs code changes — see docs/AGENTS.md.
export default defineAgent({
  id: 'mep', folder: 'mep', provider: 'openai', tier: 'strong',
  short: 'MEP', name: 'مهندس الميكانيكا والكهرباء', title: 'MEP', role: 'specialist',
  room: 'mep', discipline: 'MEP', color: '#52c0a6',
  responsibilities: ['مراجعة مخططات MEP', 'التحقق من توافق المعدات والمواد', 'فحص التعارضات مع الإنشائي'],
  allowedTasks: ['review-mep-documents', 'advisory-input'],
  restrictedTasks: ['review-architectural-drawings', 'review-structural-documents', 'review-boq', 'review-contract', 'compliance-gate'],
  requiredInputs: ['مخططات التكييف والتهوية والسباكة والإطفاء والكهرباء', 'جداول المعدات والمواصفات', 'مخططات الشفتات والأسقف المستعارة'],
  expectedOutputs: ['تقرير مراجعة MEP', 'نقاط التنسيق مع الإنشائي والمعماري وBIM', 'معلومات التصميم الناقصة', 'قضايا تحتاج متخصصاً ميكانيكياً/كهربائياً'],
  knowledgeSources: ['kb.mep', 'kb.general'],
  availableTools: ['read-attached-documents', 'read-document-register', 'request-agent-input', 'flag-escalation', 'search-knowledge-base'],
  reviewChecklist: [
    'اكتمال وثائق كل نظام: تكييف وتهوية، سباكة، إطفاء، كهرباء',
    'اتساق جداول المعدات مع المخططات',
    'مسارات الخدمات مقابل الفتحات والشفتات والأسقف',
    'متطلبات التنسيق مع الإنشائي والمعماري',
    'معلومات التصميم الناقصة (أحمال، سعات، مواصفات معدات)',
  ],
  escalationRules: [
    { when: 'نقص في بيانات تصميم نظام (أحمال، سعات)', to: 'supervisor', action: 'طلبها من المصمم؛ لا تُقدَّر' },
    { when: 'تعارض مع الإنشائي أو المعماري', to: 'bim', action: 'تنسيق نموذجي ثم تصعيد إن لم يُحسم' },
    { when: 'قضية متخصصة في الميكانيكا أو الكهرباء تتجاوز الوثائق المقدمة', to: 'supervisor', action: 'إحالة لمتخصص بشري' },
  ],
  futureSplit: [
    { id: 'mechanical', discipline: 'ميكانيكا (HVAC / سباكة / إطفاء)', knowledge: 'kb.mep.mechanical' },
    { id: 'electrical', discipline: 'كهرباء (قوى / إنارة / تيار خفيف)', knowledge: 'kb.mep.electrical' },
  ],
  notes: 'يجمع الميكانيكا والكهرباء حالياً — انظر التعليق أعلى الملف لخطوات الفصل.',
});
