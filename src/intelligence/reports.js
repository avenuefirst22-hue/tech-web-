// ─────────────────────────────────────────────────────────────
// Intelligence report exports (Phase 6 §12): CSV and Excel (PDF = printable HTML via src/deliverables).
// Every export carries reporting period, data source, generation date, filters, limitations, prepared by, approval status.
// Missing values stay EMPTY in CSV/“—” in Excel — never filled. CSV guards against spreadsheet formula injection.
// ─────────────────────────────────────────────────────────────
import { buildWorkbook } from '../deliverables/workbook.js';

const guard = (v) => { const s = v == null ? '' : String(v); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
const csvCell = (v) => { const s = guard(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function reportMeta({ title, period, dataSource, filters = {}, limitations = [], preparedBy, approval = 'pending', now = new Date() }) {
  return { title, period: period || 'غير محدد', dataSource, filters, limitations, preparedBy, approval, generatedAt: now.toISOString() };
}
const metaRows = (m) => [['التقرير', m.title], ['الفترة', typeof m.period === 'string' ? m.period : `${m.period.from} → ${m.period.to}`], ['مصدر البيانات', m.dataSource], ['المرشحات', JSON.stringify(m.filters)], ['تاريخ الإنشاء', m.generatedAt], ['أعدّه', m.preparedBy], ['الاعتماد', m.approval === 'approved' ? 'معتمد' : 'غير معتمد — قيد المراجعة'], ['القيود', m.limitations.join(' | ') || '—']];

export function toCsv(meta, columns, rows) {
  const head = metaRows(meta).map(([k, v]) => `# ${csvCell(k)}: ${csvCell(v)}`.replace(/\n/g, ' '));
  return `\uFEFF${[...head, columns.map(csvCell).join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\n')}\n`;
}

export async function toWorkbook(meta, columns, rows) {
  return buildWorkbook([
    { name: 'بيانات التقرير', rows: [...metaRows(meta).map(([k, v]) => [{ b: k }, String(v)]), []], widths: [22, 80] },
    { name: 'البيانات', rows: [columns.map((c) => ({ b: c })), ...rows.map((r) => columns.map((c) => (r[c] == null ? '—' : typeof r[c] === 'number' ? r[c] : String(r[c]))))], widths: columns.map(() => 22) },
  ]);
}

/** Dashboard KPIs: null = no data (rendered as «—»), 0 = a real zero. */
export function executiveOverview(state, { risks = null, projects = [] } = {}) {
  const t = state.tasks || [];
  return {
    activeProjects: projects.length ? projects.length : null,
    openTasks: t.filter((x) => ['running', 'blocked', 'failed', 'awaiting_approval'].includes(x.status)).length,
    pendingApprovals: t.filter((x) => x.status === 'awaiting_approval').length,
    criticalRisks: risks ? risks.list().filter((r) => r.level === 'critical' && r.status !== 'closed').length : null,
    delayedWorkflows: t.filter((x) => x.status === 'blocked' || x.status === 'failed').length,
    recentDeliverables: (state.deliverables || []).slice(0, 5).map((d) => ({ docNo: d.docNo, rev: d.rev, issuedAt: d.issuedAt })),
    dataCompleteness: { tasks: t.length > 0, risks: !!risks, projects: projects.length > 0 },
  };
}
