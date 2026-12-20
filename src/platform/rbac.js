// ─────────────────────────────────────────────────────────────
// Role-based access control + project membership (Phase 5). PURE LOGIC — it is the policy.
// It is NOT yet enforced by a real auth backend: until Supabase Auth + RLS use these same rules
// (see docs/PRODUCTION.md), the deployed site relies on Vercel Deployment Protection.
//
// Principle: least privilege, separation of duties.
//   • Only the Technical Supervisor can approve / reject / issue a technical deliverable.
//   • Administrator manages users, permissions, configuration, monitoring, audit — and CANNOT approve
//     technical work or read project documents unless also made a project member.
//   • Management sees dashboards and APPROVED deliverables; no approval authority unless explicitly granted.
//   • An AI agent is never a human principal: it can never approve, change permissions, issue, or delete audit records.
// ─────────────────────────────────────────────────────────────
export const ROLES = ['supervisor', 'engineer', 'doc-controller', 'management', 'admin'];

export const ROLE_AR = { supervisor: 'المشرف الفني', engineer: 'مهندس فني', 'doc-controller': 'مراقب وثائق', management: 'الإدارة', admin: 'مسؤول النظام' };

/** permission → scope: 'project' (needs membership) | 'system' (no project) */
export const PERMISSIONS = {
  'task.create': 'project', 'task.assign': 'project', 'task.review': 'project', 'task.approve': 'project', 'task.cancel': 'project',
  'deliverable.issue': 'project', 'deliverable.view-approved': 'project', 'deliverable.view-draft': 'project',
  'doc.upload': 'project', 'doc.revision': 'project', 'doc.register': 'project', 'doc.metadata': 'project', 'doc.download': 'project', 'doc.archive': 'project', 'transmittal.prepare': 'project',
  'comment.add': 'project', 'finding.comment': 'project',
  'project.create': 'system', 'project.edit': 'project', 'project.archive': 'project', 'project.members': 'project', 'project.view': 'project',
  'report.view': 'project', 'metrics.view': 'project', 'dashboard.view': 'project',
  'risk.confirm': 'project', 'issue.classify': 'project', 'issue.close': 'project', 'lesson.review': 'project', 'recommendation.decide': 'project',
  'agent.config': 'system', 'instruction.approve': 'system', 'instruction.deploy': 'system',
  'user.manage': 'system', 'permission.manage': 'system', 'system.config': 'system', 'integration.monitor': 'system', 'audit.view': 'system', 'security.view': 'system',
};

const ALL = Object.keys(PERMISSIONS);
const pick = (...p) => p;
export const ROLE_PERMISSIONS = {
  supervisor: new Set(ALL.filter((p) => !['user.manage', 'permission.manage', 'system.config', 'security.view', 'instruction.approve', 'instruction.deploy'].includes(p))),
  engineer: new Set(pick('task.create', 'task.assign', 'task.review', 'deliverable.view-approved', 'deliverable.view-draft', 'doc.upload', 'doc.download', 'comment.add', 'finding.comment', 'project.view', 'dashboard.view', 'issue.classify', 'issue.close', 'lesson.review', 'risk.confirm', 'recommendation.decide')),
  'doc-controller': new Set(pick('doc.upload', 'doc.revision', 'doc.register', 'doc.metadata', 'doc.download', 'doc.archive', 'transmittal.prepare', 'deliverable.view-approved', 'comment.add', 'project.view')),
  management: new Set(pick('project.view', 'dashboard.view', 'report.view', 'metrics.view', 'deliverable.view-approved')),
  admin: new Set(pick('user.manage', 'permission.manage', 'system.config', 'integration.monitor', 'audit.view', 'security.view', 'agent.config', 'instruction.approve', 'instruction.deploy', 'project.create')),
};

/** Things no AI agent may ever do, whatever it is granted. */
export const AGENT_FORBIDDEN = new Set(['task.approve', 'deliverable.issue', 'permission.manage', 'user.manage', 'system.config', 'agent.config', 'instruction.approve', 'instruction.deploy', 'audit.view', 'project.members', 'project.archive', 'risk.confirm', 'issue.classify', 'issue.close', 'lesson.review', 'recommendation.decide', 'task.cancel']);

/**
 * user = { id, roles:[...], projects:[projectId…], grants?:[perm…], kind?: 'agent' }
 * Supervisor sees every project (full technical-office access); everyone else needs membership.
 * `grants` is the ONLY way to widen a role (e.g. give Management 'task.approve'); it must be set by an admin and is audited by the caller.
 */
export function can(user, permission, { projectId = null } = {}) {
  if (!user || !PERMISSIONS[permission]) return { ok: false, reason: 'unknown' };
  if (user.kind === 'agent' && AGENT_FORBIDDEN.has(permission)) return { ok: false, reason: 'agent-forbidden' };
  const roles = (user.roles || []).filter((r) => ROLES.includes(r));
  if (!roles.length) return { ok: false, reason: 'no-role' };
  const granted = roles.some((r) => ROLE_PERMISSIONS[r].has(permission)) || (user.grants || []).includes(permission);
  if (!granted) return { ok: false, reason: 'role-denied' };
  if (PERMISSIONS[permission] === 'project') {
    if (!projectId) return { ok: false, reason: 'project-required' };
    const everywhere = roles.includes('supervisor');
    if (!everywhere && !(user.projects || []).includes(projectId)) return { ok: false, reason: 'not-a-member' };
  }
  return { ok: true };
}

export const isAllowed = (...a) => can(...a).ok;

/** Throws a typed error (used by service code so an unauthorized call cannot proceed silently). */
export function assertCan(user, permission, opts) {
  const r = can(user, permission, opts);
  if (!r.ok) { const e = new Error(`غير مصرَّح: ${permission} (${r.reason})`); e.code = 'forbidden'; e.reason = r.reason; throw e; }
  return true;
}

/** Filter any list of project-owned records down to what this user may see. */
export function visibleProjects(user, projects) {
  if (!user) return [];
  if ((user.roles || []).includes('supervisor')) return projects;
  return projects.filter((p) => (user.projects || []).includes(p.id) && can(user, 'project.view', { projectId: p.id }).ok);
}

/** Approval needs the permission AND must not be the same identity that prepared the work (agents never qualify). */
export function canApproveDeliverable(user, task, { preparedBy = [] } = {}) {
  const r = can(user, 'task.approve', { projectId: task?.request?.projectId });
  if (!r.ok) return r;
  if (preparedBy.includes(user.id)) return { ok: false, reason: 'self-approval' };
  return { ok: true };
}
