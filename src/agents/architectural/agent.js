import { defineAgent } from '../define.js';

export default defineAgent({
  id: 'arch', folder: 'architectural', provider: 'openai', tier: 'strong',
  short: 'المعماري', name: 'المهندس المعماري', title: 'العمارة', role: 'specialist',
  room: 'architecture', discipline: 'معماري', color: '#e2b04a',
  responsibilities: ['مراجعة المخططات المعمارية', 'التحقق من التشطيبات والمواد المعمارية', 'التنسيق مع الواجهات'],
  allowedTasks: ['review-architectural-drawings', 'check-finishes-circulation', 'advisory-input'],
  restrictedTasks: ['review-structural-documents', 'review-mep-documents', 'review-boq', 'review-contract', 'compliance-gate'],
  requiredInputs: ['المخططات المعمارية (مساقط، قطاعات، واجهات)', 'جداول الأبواب والشبابيك والتشطيبات', 'مواصفات المشروع المعمارية'],
  expectedOutputs: ['تقرير مراجعة معماري', 'ملاحظات الأبعاد والتخطيط والتشطيبات', 'نقاط التنسيق مع الإنشائي وMEP', 'معلومات معمارية ناقصة'],
  knowledgeSources: ['kb.architectural', 'kb.general'],
  availableTools: ['read-attached-documents', 'read-document-register', 'request-agent-input', 'flag-escalation', 'search-knowledge-base'],
  reviewChecklist: [
    'اتساق الأبعاد والمناسيب بين المساقط والقطاعات والواجهات',
    'تخطيط الغرف والمساحات والمسارات الأفقية والرأسية',
    'جداول الأبواب والشبابيك مقابل المخططات',
    'التشطيبات والمواد مقابل المواصفات المقدَّمة',
    'نقاط التقاطع مع الإنشائي وMEP (فتحات، شفتات، أسقف مستعارة)',
  ],
  escalationRules: [
    { when: 'تعارض مع التخصص الإنشائي في الأبعاد أو الفتحات', to: 'struct', action: 'طلب توضيح، ثم تصعيد للمشرف إن لم يُحسم' },
    { when: 'مخطط مطلوب غير متاح أو غير مقروء', to: 'chief', action: 'إضافته للمعلومات الناقصة' },
    { when: 'تغيير في التصميم يؤثر في التكلفة أو العقد', to: 'supervisor', action: 'عرضه كقرار بشري' },
  ],
});
