// ─────────────────────────────────────────────────────────────
// Recommendation engine (Phase 6 §9). Generates evidence-backed SUGGESTIONS from real state; a human
// accepts / rejects / defers / assigns / comments. Accepting records a decision — it NEVER executes anything:
// there is no code path from a recommendation to an approval, cost, contract or engineering change.
// ─────────────────────────────────────────────────────────────
import { can } from '../platform/rbac.js';

export const REC_STATUS = ['open', 'accepted', 'rejected', 'deferred'];

export function generateRecommendations({ tasks = [], patterns = [], scorecards = [], now = Date.now(), staleReviewMs = 24 * 3600e3 }) {
  const out = []; let n = 0;
  const rec = (r) => out.push({ id: `REC-${String(++n).padStart(4, '0')}`, status: 'open', assignee: null, comments: [], affectsEngineeringDecision: true, ...r });
  for (const t of tasks) {
    if (t.status === 'blocked' && t.blocker) rec({ projectId: t.request.projectId, ref: { taskId: t.id }, type: 'additional-document', reason: t.blocker.reason, evidence: [{ kind: 'task', id: t.id, field: 'blocker' }], priority: 'high', action: `تزويد المهمة ${t.id} بالمستندات الناقصة: ${(t.blocker.missing || []).join('، ') || '—'}`, confidence: 'high' });
    if (t.status === 'awaiting_approval' && now - (t.stages.find((s) => s.id === 'supervisor')?.startedAt ?? now) > staleReviewMs) rec({ projectId: t.request.projectId, ref: { taskId: t.id }, type: 'review-delayed', reason: 'المراجعة/الاعتماد متأخر عن الحد المحدد', evidence: [{ kind: 'task', id: t.id, field: 'supervisor.startedAt' }], priority: 'medium', action: `مراجعة المهمة ${t.id} واتخاذ قرار`, confidence: 'high' });
    if (t.draft?.gates && !t.draft.gates.passed) rec({ projectId: t.request.projectId, ref: { taskId: t.id }, type: 'quality-gate', reason: 'قائمة الجودة تحتوي بنوداً فاشلة', evidence: t.draft.gates.gates.filter((g) => g.status === 'fail').map((g) => ({ kind: 'gate', id: g.id, detail: g.detail })), priority: 'high', action: 'راجع بنود الجودة الفاشلة قبل الاعتماد', confidence: 'high' });
  }
  for (const p of patterns) rec({ projectId: p.projects.length === 1 ? p.projects[0] : null, ref: { category: p.category, discipline: p.discipline }, type: 'recurring-issue', reason: `${p.categoryAr}: ${p.occurrences} حالة (${p.confidence})`, evidence: p.sources.map((s) => ({ kind: 'issue', ...s })), priority: p.statisticallyMeaningful ? 'high' : 'medium', action: p.suggestedAction, confidence: p.confidence });
  for (const s of scorecards) for (const e of s.repeatedErrors) rec({ projectId: null, ref: { agentId: s.agentId }, type: 'agent-instruction', reason: `خطأ متكرر «${e.code}» ×${e.count} للوكيل ${s.agentId}`, evidence: [{ kind: 'scorecard', agentId: s.agentId, code: e.code, count: e.count }], priority: 'low', action: 'افتح اقتراح تعديل تعليمات (يحتاج موافقة المسؤول ولا يُطبَّق آلياً)', confidence: e.count >= 5 ? 'medium' : 'low' });
  return out.filter((r) => r.evidence.length);   // no evidence → no recommendation
}

export function decide(rec, user, action, { assignee, comment } = {}) {
  const c = can(user, 'recommendation.decide', { projectId: rec.projectId || undefined });
  const global = !rec.projectId && (user?.roles || []).some((r) => r === 'supervisor');
  if (!c.ok && !global) { const e = new Error(`غير مصرَّح (${c.reason})`); e.code = 'forbidden'; throw e; }
  if (action === 'accept') rec.status = 'accepted'; else if (action === 'reject') rec.status = 'rejected'; else if (action === 'defer') rec.status = 'deferred';
  else if (action === 'assign') { if (!assignee) throw new Error('المكلَّف مطلوب'); rec.assignee = assignee; }
  else if (action === 'comment') { if (!comment?.trim()) throw new Error('التعليق فارغ'); }
  else throw new Error('إجراء غير معروف');
  if (comment?.trim()) rec.comments.push({ by: user.id, text: comment.trim() });
  rec.decidedBy = user.id; return rec;   // records the human decision only
}
