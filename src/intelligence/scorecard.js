// ─────────────────────────────────────────────────────────────
// Agent Performance Scorecard from RECORDED execution data (Phase 6 §4).
// Design rules (deliberate):
//   • NO overall score and NO ranking: volume is shown as information only and never rewarded.
//   • Every percentage carries its sample size (n) and a sufficiency flag.
//   • Metrics are per agent AND per discipline; cross-discipline comparison is marked not comparable
//     (different tasks have different difficulty — a service-type mix is shown so readers can judge).
//   • Evidence quality = share of findings that cite a document whose content was actually read.
// ─────────────────────────────────────────────────────────────
import { rate, mean } from './stats.js';

export function agentScorecards(tasks, { prices = null } = {}) {
  const by = new Map();
  const slot = (id) => by.get(id) || by.set(id, { agentId: id, tasks: new Set(), stagesDone: 0, stagesFailed: 0, durations: [], services: {}, findings: 0, supported: 0, reports: 0, sections: 0, revisionTasks: new Set(), decided: new Set(), rejected: new Set(), blocked: new Set(), errorCodes: {}, tokensIn: 0, tokensOut: 0, hasUsage: false, cost: prices ? 0 : null, costComplete: !!prices }).get(id);

  for (const t of tasks) {
    const svc = t.request?.serviceId;
    for (const s of t.stages || []) {
      for (const id of s.actorIds || []) {
        const a = slot(id); a.tasks.add(t.id); a.services[svc] = (a.services[svc] || 0) + 1;
        if (s.status === 'done') { a.stagesDone++; if (s.startedAt != null && s.endedAt != null) a.durations.push(s.endedAt - s.startedAt); }
        if (s.status === 'failed') a.stagesFailed++;
        if (t.revisionCount > 0 && s.id === 'revision') a.revisionTasks.add(t.id);
        if (t.status === 'rejected' && s.id !== 'supervisor') a.rejected.add(t.id);
        if (t.status === 'completed' || t.status === 'rejected') a.decided.add(t.id);
        if (t.status === 'blocked') a.blocked.add(t.id);
      }
      for (const r of s.reports || []) {
        const a = slot(r.agentId); const rep = r.report; if (!rep) continue; a.reports++;
        const fs = [...(rep.findings || []), ...(rep.nonconformities || [])]; a.findings += fs.length; a.supported += fs.filter((f) => f.supported).length;
        // completeness = how many of the key sections the report actually filled (not how long it is)
        const filled = [rep.methodology, rep.findings?.length, rep.confidence?.limitations?.length, rep.missingInformation?.length != null, rep.humanDecisions?.length != null, rep.documentsReviewed?.length].filter(Boolean).length; a.sections += filled / 6;
      }
      if (s.usage && s.actorIds?.[0]) { const a = slot(s.actorIds[0]); a.hasUsage = true; a.tokensIn += s.usage.inputTokens || 0; a.tokensOut += s.usage.outputTokens || 0; if (prices) { const p = prices[`${s.provider}/${s.model}`]; if (p) a.cost += ((s.usage.inputTokens || 0) * p.in + (s.usage.outputTokens || 0) * p.out) / 1e6; else a.costComplete = false; } }
    }
    if (t.failure?.agentId) { const a = slot(t.failure.agentId); a.errorCodes[t.failure.code] = (a.errorCodes[t.failure.code] || 0) + 1; }
  }
  return [...by.values()].map((a) => ({
    agentId: a.agentId,
    volume: { tasks: a.tasks.size, stagesDone: a.stagesDone, note: 'معلومة فقط — لا تُكافأ الكثرة' },
    failed: rate(a.stagesFailed, a.stagesDone + a.stagesFailed),
    blocked: { tasks: a.blocked.size },
    avgExecutionMs: a.durations.length ? { value: mean(a.durations), n: a.durations.length } : { value: null, n: 0, missing: true },
    revisionFrequency: rate(a.revisionTasks.size, a.tasks.size),
    supervisorRejectionRate: rate(a.rejected.size, a.decided.size),
    evidenceQuality: rate(a.supported, a.findings),
    outputCompleteness: a.reports ? { value: a.sections / a.reports, n: a.reports } : { value: null, n: 0, missing: true },
    repeatedErrors: Object.entries(a.errorCodes).filter(([, n]) => n >= 2).map(([code, n]) => ({ code, count: n })),
    serviceMix: a.services,
    usage: a.hasUsage ? { input: a.tokensIn, output: a.tokensOut, estimatedCost: a.cost, costComplete: prices ? a.costComplete : null } : null,
    comparableAcrossDisciplines: false,
  }));
}
