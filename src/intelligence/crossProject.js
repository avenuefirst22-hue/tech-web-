// ─────────────────────────────────────────────────────────────
// Cross-project comparison (Phase 6 §8). Access rules:
//   • Detailed rows only for projects the user can view (membership; supervisor = all).
//   • Management gets AGGREGATED numbers across the projects it may view, with NO source references.
//   • Other projects are never listed, counted or hinted at.
// records: [{ projectId, metric, value, n, sources:[…] }]
// ─────────────────────────────────────────────────────────────
import { can } from '../platform/rbac.js';
import { MIN_SAMPLE } from './stats.js';

export function compareProjects(user, records, { metric } = {}) {
  const mine = records.filter((r) => (!metric || r.metric === metric) && can(user, 'project.view', { projectId: r.projectId }).ok);
  const aggregateOnly = (user?.roles || []).includes('management') && !(user.roles || []).some((r) => ['supervisor', 'engineer'].includes(r));
  if (aggregateOnly) {
    const n = mine.reduce((s, r) => s + (r.n || 0), 0); const vals = mine.filter((r) => Number.isFinite(r.value));
    return { mode: 'aggregate', projects: mine.length, n, value: vals.length ? vals.reduce((s, r) => s + r.value * (r.n || 1), 0) / Math.max(1, vals.reduce((s, r) => s + (r.n || 1), 0)) : null, sufficient: n >= MIN_SAMPLE, note: 'مجمَّع — بلا مراجع تفصيلية' };
  }
  return { mode: 'detail', rows: mine.map((r) => ({ projectId: r.projectId, metric: r.metric, value: r.value, n: r.n, sufficient: (r.n || 0) >= MIN_SAMPLE, sources: r.sources || [] })), note: 'قارن بحذر: اختلاف حجم المشاريع وأنواع الخدمات قد يفسّر الفروق' };
}
