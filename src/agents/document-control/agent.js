import { defineAgent } from '../define.js';

export default defineAgent({
  id: 'doccontrol', folder: 'document-control', provider: 'openai', tier: 'fast',
  short: 'مراقب الوثائق', name: 'مراقب الوثائق', title: 'مراقبة الوثائق', role: 'specialist',
  room: 'documents', discipline: 'وثائق', color: '#8d9db3',
  responsibilities: ['استرجاع المخططات والمواصفات من المكتبة', 'ترقيم المستندات وأكواد المراجعات', 'إصدار المخرجات المعتمدة'],
  allowedTasks: ['manage-documents', 'track-revisions', 'issue-documents', 'advisory-input'],
  restrictedTasks: ['review-structural-documents', 'review-architectural-drawings', 'review-mep-documents', 'technical-review', 'compliance-gate'],
  requiredInputs: ['سجل الوثائق الحالي', 'ترميز المشروع', 'قائمة المرفقات الواردة'],
  expectedOutputs: ['سجل بالوثائق المتاحة وإصداراتها', 'قائمة الوثائق الناقصة', 'رقم المخرج ورمز المراجعة عند الإصدار'],
  knowledgeSources: ['kb.documents', 'kb.general'],
  availableTools: ['read-document-register', 'read-attached-documents', 'flag-escalation'],
  reviewChecklist: [
    'هل لكل وثيقة رقم وإصدار وحالة اعتماد؟',
    'هل هناك وثائق مطلوبة غير موجودة بالسجل؟',
    'هل هناك أكثر من إصدار لنفس الوثيقة دون بيان الساري؟',
    'هل رقم المخرج ورمز مراجعته متسقان مع نظام الترقيم؟',
  ],
  escalationRules: [
    { when: 'وثيقة ذات إصدار متعارض أو غير معروف الحالة', to: 'chief', action: 'طلب تحديد الإصدار الساري' },
    { when: 'وثيقة مطلوبة غير متاحة نهائياً', to: 'supervisor', action: 'طلب توفيرها من العميل أو الموقع' },
  ],
});
