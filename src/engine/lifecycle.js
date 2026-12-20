// ─────────────────────────────────────────────────────────────
// Phase 4 task lifecycle — a DERIVED VIEW over the existing workflow engine (no parallel engine).
// The engine's 12 stages and its task statuses are the source of truth; lifecycleOf() names where a
// task is in the Phase-4 vocabulary so the UI, audit and reports speak one language.
//
//   CREATED → INPUT_VALIDATION → DOCUMENT_RETRIEVAL → TASK_PLANNING → ASSIGNED → IN_PROGRESS →
//   COLLABORATION → SELF_REVIEW → TECHNICAL_REVIEW → (REVISION_REQUIRED) → SUPERVISOR_APPROVAL →
//   APPROVED → DELIVERABLE_GENERATED → ISSUED        terminal: REJECTED · BLOCKED* · FAILED* · CANCELLED
//   (* BLOCKED and FAILED are waiting states: the supervisor can resume them.)
// ─────────────────────────────────────────────────────────────
export const LIFECYCLE = [
  'CREATED', 'INPUT_VALIDATION', 'DOCUMENT_RETRIEVAL', 'TASK_PLANNING', 'ASSIGNED', 'IN_PROGRESS', 'COLLABORATION',
  'SELF_REVIEW', 'TECHNICAL_REVIEW', 'REVISION_REQUIRED', 'SUPERVISOR_APPROVAL', 'APPROVED', 'DELIVERABLE_GENERATED', 'ISSUED',
];
export const TERMINAL = ['ISSUED', 'REJECTED', 'CANCELLED'];
export const WAITING = ['BLOCKED', 'FAILED'];

export const LIFECYCLE_AR = {
  CREATED: 'أُنشئت', INPUT_VALIDATION: 'التحقق من المدخلات', DOCUMENT_RETRIEVAL: 'استرجاع الوثائق', TASK_PLANNING: 'تخطيط المهمة', ASSIGNED: 'أُسندت',
  IN_PROGRESS: 'قيد التنفيذ', COLLABORATION: 'تعاون', SELF_REVIEW: 'مراجعة ذاتية', TECHNICAL_REVIEW: 'مراجعة فنية', REVISION_REQUIRED: 'تعديل مطلوب',
  SUPERVISOR_APPROVAL: 'بانتظار اعتماد المشرف', APPROVED: 'معتمدة', DELIVERABLE_GENERATED: 'المخرج مُولَّد', ISSUED: 'صدرت',
  REJECTED: 'مرفوضة', BLOCKED: 'معطّلة — ناقص مدخلات', FAILED: 'فشل التنفيذ', CANCELLED: 'ملغاة',
};

const BY_STAGE = {
  intake: 'CREATED', scope: 'INPUT_VALIDATION', retrieval: 'DOCUMENT_RETRIEVAL', governance: 'TASK_PLANNING', assignment: 'ASSIGNED',
  execution: 'IN_PROGRESS', collaboration: 'COLLABORATION', review: 'TECHNICAL_REVIEW', revision: 'REVISION_REQUIRED',
  compliance: 'TECHNICAL_REVIEW', supervisor: 'SUPERVISOR_APPROVAL', issuance: 'DELIVERABLE_GENERATED',
};

/** @returns one of LIFECYCLE ∪ { REJECTED, BLOCKED, FAILED, CANCELLED } */
export function lifecycleOf(task) {
  if (!task) return null;
  if (task.status === 'cancelled') return 'CANCELLED';
  if (task.status === 'rejected') return 'REJECTED';
  if (task.status === 'blocked') return 'BLOCKED';
  if (task.status === 'failed') return 'FAILED';
  if (task.status === 'completed') return 'ISSUED';
  if (task.status === 'awaiting_approval') return 'SUPERVISOR_APPROVAL';
  const st = task.stages?.[task.stageIndex];
  if (!st) return 'CREATED';
  // the specialist's own checklist runs at the end of the execution stage
  if (st.id === 'execution' && st.status === 'done') return 'SELF_REVIEW';
  // a task whose supervisor stage is done but issuance hasn't started: APPROVED
  const sup = task.stages.find((s) => s.id === 'supervisor');
  if (sup?.status === 'done' && st.id === 'issuance' && st.status !== 'done') return st.status === 'active' ? 'DELIVERABLE_GENERATED' : 'APPROVED';
  return BY_STAGE[st.id] || 'IN_PROGRESS';
}

/** Allowed Phase-4 transitions (used to validate any external/automated state change and by tests). */
export function canTransition(from, to) {
  if (from === to) return true;
  if (TERMINAL.includes(from)) return false;
  if (to === 'CANCELLED') return true;               // the supervisor can cancel anything not finished
  if (WAITING.includes(from)) return to !== 'ISSUED' && to !== 'APPROVED'; // resume to an earlier/equal working state only
  if (to === 'BLOCKED' || to === 'FAILED') return !['APPROVED', 'DELIVERABLE_GENERATED'].includes(from);
  if (to === 'REJECTED') return from === 'SUPERVISOR_APPROVAL';
  if (from === 'REVISION_REQUIRED' || from === 'TECHNICAL_REVIEW' || from === 'SUPERVISOR_APPROVAL') {
    if (to === 'REVISION_REQUIRED' || to === 'IN_PROGRESS') return true; // revision loop
  }
  const a = LIFECYCLE.indexOf(from); const b = LIFECYCLE.indexOf(to);
  return a >= 0 && b >= 0 && b > a; // otherwise only forward
}

/** Which agent holds the task right now (the engine's active stage actors). */
export function currentAssignee(task) {
  const st = task?.stages?.[task.stageIndex];
  return st?.actorIds || [];
}
