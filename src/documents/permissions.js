// ─────────────────────────────────────────────────────────────
// Document access control. Pure functions — the same check runs in the browser
// library, in retrieval, and (Phase 5) on the server.
//
// A document carries:
//   projectId           documents NEVER cross projects
//   discipline          → its knowledge collection
//   access: {
//     restricted: bool  true → ONLY the listed agents/roles may read it
//     agents:    [ids]  agents explicitly granted (the "assign to agent" action)
//     roles:     [..]   human roles allowed (default: all office roles)
//   }
//
// A principal is who is asking:
//   { kind: 'agent', agent }                          an AI agent (its profile)
//   { kind: 'user', role: 'supervisor' | ... }        a human
// plus the project the work belongs to (`projectId`) — an agent working on project A
// can never read project B, whatever its discipline.
// ─────────────────────────────────────────────────────────────
import { collectionOf } from './types.js';

/** Agents that review across disciplines may read every collection of THEIR project (not other projects). */
export const CROSS_DISCIPLINE = new Set(['chief', 'governance', 'qaqc', 'doccontrol']);

export const HUMAN_ROLES = ['supervisor', 'engineer', 'doc-controller', 'management', 'admin'];

/**
 * @returns {{ ok: boolean, reason?: string }}
 * Rules, in order (first failing rule wins):
 *  1. archived documents are visible only to humans.
 *  2. project isolation.
 *  3. explicit grant always works (agents[] / roles[]).
 *  4. restricted documents need an explicit grant.
 *  5. agents: cross-discipline reviewers, or a collection listed in the agent's knowledgeSources.
 *  6. humans: any role in access.roles (default: every role except 'management' for unapproved drafts).
 */
export function canAccess(doc, principal, projectId) {
  if (!doc || !principal) return { ok: false, reason: 'no-principal' };
  const acc = doc.access || {};
  if (projectId && doc.projectId !== projectId) return { ok: false, reason: 'other-project' };

  if (principal.kind === 'agent') {
    const a = principal.agent;
    if (!a?.id) return { ok: false, reason: 'no-agent' };
    if (doc.archived) return { ok: false, reason: 'archived' };
    if ((acc.agents || []).includes(a.id)) return { ok: true };
    if (acc.restricted) return { ok: false, reason: 'restricted' };
    if (CROSS_DISCIPLINE.has(a.id)) return { ok: true };
    if ((a.knowledgeSources || []).includes(collectionOf(doc.discipline))) return { ok: true };
    return { ok: false, reason: 'outside-discipline' };
  }

  if (principal.kind === 'user') {
    if (!HUMAN_ROLES.includes(principal.role)) return { ok: false, reason: 'unknown-role' };
    if (principal.role === 'admin' || principal.role === 'supervisor') return { ok: true };
    if (acc.roles && !acc.roles.includes(principal.role)) return { ok: false, reason: 'role-not-granted' };
    if (acc.restricted && !(acc.roles || []).includes(principal.role)) return { ok: false, reason: 'restricted' };
    if (principal.role === 'management' && doc.approvalStatus !== 'approved') return { ok: false, reason: 'management-sees-approved-only' };
    return { ok: true };
  }
  return { ok: false, reason: 'unknown-principal' };
}

export const agentPrincipal = (agent) => ({ kind: 'agent', agent });
export const userPrincipal = (role) => ({ kind: 'user', role });
