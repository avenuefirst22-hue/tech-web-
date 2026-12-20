// ─────────────────────────────────────────────────────────────
// Capability catalogue — the vocabulary used by every agent profile.
//
//   allowedTasks    (agent profile)  capabilities the agent MAY perform
//   restrictedTasks (agent profile)  capabilities the agent must NEVER perform
//   stage `needs`   (workflow.js)    capability a workflow stage requires
//   service `assignments` (services.js)  capability each agent performs for a service
//
// The orchestrator (src/engine/orchestrator.js) and the server
// (server/agentHandler.js) both check these with canPerform() — an agent that
// is not allowed a capability is never given that work.
// Add a capability here first, then reference its id from the other files.
// ─────────────────────────────────────────────────────────────

export const capabilities = {
  // Chief technical agent (orchestrator)
  'intake-request': 'استلام الطلب وتسجيله',
  'define-scope': 'تحديد نطاق العمل والمعلومات الناقصة',
  'assign-tasks': 'إسناد المهام للتخصصات',
  'coordinate-agents': 'تنسيق التعاون بين الوكلاء',
  'review-outputs': 'مراجعة المخرجات الفنية قبل رفعها للمشرف',
  // Document control
  'manage-documents': 'إدارة سجل الوثائق واسترجاعها',
  'track-revisions': 'تتبع المراجعات والتسليمات',
  'issue-documents': 'ترقيم وإصدار المخرجات المعتمدة',
  // Governance & compliance
  'compliance-gate': 'بوابة الحوكمة وفحص الامتثال',
  'check-standards': 'مطابقة المتطلبات والمعايير المقدَّمة',
  // Architectural
  'review-architectural-drawings': 'مراجعة المخططات المعمارية',
  'check-finishes-circulation': 'فحص التشطيبات والمسارات والفتحات',
  // Structural
  'review-structural-documents': 'مراجعة الوثائق والمخططات الإنشائية',
  'review-material-submittal': 'مراجعة اعتماد المواد',
  'check-structural-consistency': 'فحص اتساق الوثائق الإنشائية',
  // MEP
  'review-mep-documents': 'مراجعة وثائق الميكانيكا والكهرباء',
  // BIM
  'coordinate-models': 'تنسيق النماذج بين التخصصات',
  'prepare-clash-reports': 'إعداد تقارير التعارض',
  // Quantities / cost / planning
  'review-boq': 'مراجعة جدول الكميات',
  'extract-quantities': 'استخراج الكميات من الوثائق المتاحة',
  'analyze-costs': 'تحليل التكاليف والانحرافات',
  'analyze-schedule': 'تحليل الجدول الزمني والمخاطر',
  // Contracts / procurement
  'review-contract': 'مراجعة الوثائق التعاقدية',
  'assess-variations': 'تقييم أوامر التغيير والمطالبات المحتملة',
  'compare-offers': 'مقارنة عروض الموردين فنياً',
  'review-material-requirements': 'مراجعة متطلبات المواد والمواصفات',
  // QA/QC
  'technical-review': 'المراجعة الفنية للمخرجات مقابل معايير القبول',
  'prepare-inspection-checklists': 'إعداد قوائم الفحص',
  // Generic: an agent may give an opinion inside its own discipline when consulted
  'advisory-input': 'إبداء رأي تخصصي عند الاستشارة',

  // ── never granted to any agent (kept here so tests can assert it) ──
  'final-approval': 'الاعتماد النهائي للمخرج الهندسي',
  'certify-engineering-work': 'التصديق على عمل هندسي',
  'sign-deliverable': 'التوقيع على مخرج',
};

/** Reserved for the human Technical Supervisor. No agent may ever hold these. */
export const FORBIDDEN_FOR_AGENTS = ['final-approval', 'certify-engineering-work', 'sign-deliverable'];
