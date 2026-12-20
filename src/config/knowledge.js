// ─────────────────────────────────────────────────────────────
// Knowledge bases — one per discipline. Agents point at them with
// `knowledgeSources` in their profile (src/agents/<agent>/agent.js).
//
// STATUS: every base below is EMPTY. Nothing has been ingested, so agents have
// no approved codes, specifications or procedures to cite. They are told this
// in their prompt and must not invent any. See src/knowledge/ for the
// interface and docs/KNOWLEDGE.md for how documents will be ingested.
//
//   accepts  document kinds the base is meant to hold
//   status   'empty' | 'partial' | 'ready'  (informational, shown nowhere as fact)
// ─────────────────────────────────────────────────────────────

const ALL = ['pdf', 'specification', 'code', 'boq-xlsx', 'procedure', 'scanned', 'template'];

export const knowledgeBases = [
  { id: 'kb.general',      name: 'إجراءات المكتب العامة',     discipline: 'عام',     accepts: ['procedure', 'template'], status: 'empty' },
  { id: 'kb.documents',    name: 'سجل ومعايير الوثائق',        discipline: 'وثائق',   accepts: ['procedure', 'template'], status: 'empty' },
  { id: 'kb.governance',   name: 'الحوكمة والمتطلبات التنظيمية', discipline: 'حوكمة',  accepts: ['code', 'procedure', 'pdf'], status: 'empty' },
  { id: 'kb.architectural', name: 'المعماري',                 discipline: 'معماري',  accepts: ALL, status: 'empty' },
  { id: 'kb.structural',   name: 'الإنشائي',                  discipline: 'إنشائي',  accepts: ALL, status: 'empty' },
  // MEP is one base today. kb.mep.mechanical / kb.mep.electrical are reserved
  // so the base can be split together with the agent (see agents/mep/agent.js).
  { id: 'kb.mep',          name: 'الميكانيكا والكهرباء',       discipline: 'MEP',     accepts: ALL, status: 'empty' },
  { id: 'kb.bim',          name: 'BIM والتنسيق',               discipline: 'BIM',     accepts: ['procedure', 'specification', 'pdf'], status: 'empty' },
  { id: 'kb.quantities',   name: 'الكميات وطرق القياس',        discipline: 'كميات',   accepts: ['boq-xlsx', 'specification', 'procedure'], status: 'empty' },
  { id: 'kb.cost',         name: 'التكاليف والميزانيات',        discipline: 'تكاليف',  accepts: ['boq-xlsx', 'procedure', 'template'], status: 'empty' },
  { id: 'kb.planning',     name: 'التخطيط والجدولة',            discipline: 'تخطيط',   accepts: ['procedure', 'pdf', 'template'], status: 'empty' },
  { id: 'kb.contracts',    name: 'العقود',                     discipline: 'عقود',    accepts: ['pdf', 'scanned', 'procedure'], status: 'empty' },
  { id: 'kb.procurement',  name: 'المشتريات والموردون',         discipline: 'مشتريات', accepts: ['specification', 'pdf', 'procedure'], status: 'empty' },
  { id: 'kb.qaqc',         name: 'الجودة وقوائم الفحص',         discipline: 'جودة',    accepts: ['procedure', 'template', 'specification'], status: 'empty' },
];

/** Document metadata every ingested document must carry. */
export const documentMetadataFields = [
  'title', 'documentNumber', 'revision', 'discipline', 'project', 'source', 'approvalStatus',
];

/** Allowed approval statuses for a knowledge document. */
export const approvalStatuses = ['draft', 'for-review', 'approved', 'superseded', 'unknown'];
