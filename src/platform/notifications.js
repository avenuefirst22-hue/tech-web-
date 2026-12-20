// ─────────────────────────────────────────────────────────────
// In-app notifications DERIVED from real engine state (Phase 5). Nothing is invented: an empty office has no notifications.
// Each carries type, project, related task/deliverable, timestamp, read state and a navigation link.
// Read-state is stored apart (a Set of ids) so it can live in localStorage now and in a table later.
// ─────────────────────────────────────────────────────────────
export const NOTIFICATION_TYPES = ['task-assigned', 'task-completed', 'missing-documents', 'task-blocked', 'review-requested', 'approval-requested', 'revision-requested', 'deliverable-approved', 'ai-failed'];

export function deriveNotifications(state, { readIds = new Set(), projectId = null, allowedProjects = null } = {}) {
  const out = [];
  const push = (type, t, at, text, extra = {}) => out.push({ id: `${type}:${t.id}:${at}`, type, projectId: t.request?.projectId, taskId: t.id, at, text, link: `#task/${t.id}`, read: readIds.has(`${type}:${t.id}:${at}`), ...extra });
  for (const t of state.tasks || []) {
    if (projectId && t.request?.projectId !== projectId) continue;
    if (allowedProjects && !allowedProjects.includes(t.request?.projectId)) continue; // project isolation
    push('task-assigned', t, t.createdAt, `أُنشئت المهمة ${t.id} وأُسندت إلى المكتب الفني`);
    if (t.status === 'blocked' && t.blocker) { push('task-blocked', t, t.blocker.at, `المهمة ${t.id} معطّلة: ${t.blocker.reason}`); push('missing-documents', t, t.blocker.at, `مستندات ناقصة للمهمة ${t.id}`); }
    if (t.status === 'failed' && t.failure) push('ai-failed', t, t.failure.at, `فشل تنفيذ «${t.failure.stageName}»: ${t.failure.message}`);
    if (t.stages?.find((s) => s.id === 'review')?.status === 'active') push('review-requested', t, t.stages.find((s) => s.id === 'review').startedAt || t.createdAt, `المراجعة الفنية جارية للمهمة ${t.id}`);
    if (t.status === 'awaiting_approval') push('approval-requested', t, t.stages.find((s) => s.id === 'supervisor')?.startedAt || t.createdAt, `المهمة ${t.id} بانتظار اعتماد المشرف`);
    if (t.revisionCount > 0) push('revision-requested', t, t.createdAt + t.revisionCount, `طُلب تعديل للمهمة ${t.id}: ${t.supervisorNote || ''}`);
    if (t.status === 'completed') push('task-completed', t, t.stages?.at(-1)?.endedAt || t.createdAt, `اكتملت المهمة ${t.id}`);
  }
  for (const d of state.deliverables || []) {
    const t = (state.tasks || []).find((x) => x.id === d.taskId);
    if (!t || (projectId && t.request?.projectId !== projectId) || (allowedProjects && !allowedProjects.includes(t.request?.projectId))) continue;
    push('deliverable-approved', t, d.issuedAt, `صدر ${d.docNo} Rev ${d.rev}`, { deliverableId: d.id });
  }
  return out.sort((a, b) => b.at - a.at);
}

export const unreadCount = (list) => list.filter((n) => !n.read).length;
