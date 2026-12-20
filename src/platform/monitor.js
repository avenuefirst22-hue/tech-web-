// ─────────────────────────────────────────────────────────────
// Monitoring metrics derived from REAL engine state + optional /api/health + job stats (Phase 5).
// Never includes secrets, document text or personal data: only counts, durations, codes and ids.
// Missing data is `null` (not 0). Estimated cost is null unless a price table is supplied.
// ─────────────────────────────────────────────────────────────
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

export function engineeringMetrics(state, { overdueMs = 24 * 3600e3, now = Date.now() } = {}) {
  const tasks = state.tasks || [];
  return {
    open: tasks.filter((t) => ['running', 'awaiting_approval', 'blocked', 'failed'].includes(t.status)).length,
    blocked: tasks.filter((t) => t.status === 'blocked').length,
    failed: tasks.filter((t) => t.status === 'failed').length,
    pendingReviews: tasks.filter((t) => t.status === 'awaiting_approval').length,
    approvedDeliverables: (state.deliverables || []).length,
    revisionRequests: tasks.reduce((n, t) => n + (t.revisionCount || 0), 0),
    overdue: tasks.filter((t) => ['running', 'awaiting_approval', 'blocked'].includes(t.status) && now - t.createdAt > overdueMs).length,
    total: tasks.length,
  };
}

/** @param prices { [provider/model]: { in: perMillionInput, out: perMillionOutput } } (supplied by the admin, never guessed) */
export function aiMetrics(state, { prices = null } = {}) {
  const stages = (state.tasks || []).flatMap((t) => t.stages || []);
  const live = stages.filter((s) => s.source === 'live');
  const durations = live.filter((s) => s.startedAt != null && s.endedAt != null).map((s) => s.endedAt - s.startedAt);
  const byProvider = {}; let tin = 0; let tout = 0; let hasUsage = false; let cost = prices ? 0 : null; let costComplete = !!prices;
  for (const s of live) {
    const k = `${s.provider || '?'}/${s.model || '?'}`; byProvider[k] = (byProvider[k] || 0) + 1;
    if (s.usage) { hasUsage = true; tin += s.usage.inputTokens || 0; tout += s.usage.outputTokens || 0; }
    if (prices) { const p = prices[k]; if (p && s.usage) cost += ((s.usage.inputTokens || 0) * p.in + (s.usage.outputTokens || 0) * p.out) / 1e6; else costComplete = false; }
  }
  return {
    completedExecutions: live.length,
    failedExecutions: (state.tasks || []).reduce((n, t) => n + (t.apiErrors || 0), 0), // each failed live call is counted once
    apiErrors: (state.tasks || []).reduce((n, t) => n + (t.apiErrors || 0), 0),
    activeExecutions: stages.filter((s) => s.status === 'active' && s.source !== 'simulated').length,
    avgExecutionMs: avg(durations), providerUsage: byProvider,
    tokens: hasUsage ? { input: tin, output: tout } : null,
    estimatedCost: cost, costComplete: prices ? costComplete : null,
  };
}

/** Alerts from facts only. `health` = { database, storage, ai } each true/false/undefined (unknown ≠ down). */
export function alerts({ state, health = {}, jobs = null, usageLimit = null, unauthorizedAttempts = 0 }) {
  const a = []; const add = (code, severity, text) => a.push({ code, severity, text });
  if (health.ai === false) add('ai-provider-down', 'critical', 'مزوّد الذكاء الاصطناعي غير متاح');
  if (health.database === false) add('db-down', 'critical', 'تعذر الاتصال بقاعدة البيانات');
  if (health.storage === false) add('storage-down', 'critical', 'تعذر الاتصال بالتخزين');
  if (jobs && jobs.failed > 0) add('jobs-failed', 'warn', `${jobs.failed} مهمة خلفية فاشلة`);
  const m = aiMetrics(state);
  if (usageLimit != null && m.apiErrors + m.completedExecutions > usageLimit) add('high-api-usage', 'warn', 'استهلاك عالٍ لواجهة الذكاء الاصطناعي');
  if (unauthorizedAttempts > 0) add('unauthorized', 'warn', `${unauthorizedAttempts} محاولة وصول غير مصرّح بها`);
  return a;
}
