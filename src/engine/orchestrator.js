// ─────────────────────────────────────────────────────────────
// Orchestrator — the Chief Technical Agent's deterministic planning step.
// Runs when a request is created, BEFORE any model is called, and decides:
//   * which documents the service expects and what is missing,
//   * which disciplines take part (service primary/supporting + any the
//     request text names, capped) and which capability each one performs,
//   * whether any agent would be given work it is not permitted to do.
// Pure functions (no engine state, no network) so they are easy to test.
// The Chief's model-written scope (stage "scope") receives this plan as input.
// ─────────────────────────────────────────────────────────────
import { agents as allAgents } from '../config/agents.js';
import { stages as stageDefs, maxExtraConsultants } from '../config/workflow.js';
import { canPerform, capabilityFor } from '../agents/permissions.js';
import { mentionedAgents } from './addressing.js';

/** What the supervisor's attachments actually give the agents to read. */
export function evidenceLevel(attachments = []) {
  if (!attachments.length) return 'none';
  const readable = attachments.some((a) => (a.extracted && a.extracted.length) || ((a.kind === 'image' || a.kind === 'pdf') && a.dataUrl));
  return readable ? 'content' : 'names-only';
}

/** Agent ids that act in fixed-agent stages (Chief, Document Control, Governance, QA/QC). */
const fixedStageAgents = (stageList) => new Set(stageList.filter((s) => s.actor.agent).map((s) => s.actor.agent));

/** Agent ids acting at a stage for a service (kept local to avoid a circular import). */
function actorsAt(def, service) {
  const a = def.actor;
  if (a.agent) return [a.agent];
  if (a.primary) return [service.primary];
  if (a.supporting) return [...service.supporting];
  return [];
}

/** The service as this task will actually run it: extra consulted agents appended. */
export function effectiveService(service, plan) {
  if (!plan || !plan.extras?.length) return service;
  return {
    ...service,
    supporting: [...service.supporting, ...plan.extras.map((e) => e.agentId)],
    assignments: { ...(service.assignments || {}), ...Object.fromEntries(plan.extras.map((e) => [e.agentId, 'advisory-input'])) },
  };
}

/** Stage-by-stage permission check. Returns [{ stageId, agentId, capability, reason }]. */
export function checkPermissions(service, { agentList = allAgents, stageList = stageDefs } = {}) {
  const byId = Object.fromEntries(agentList.map((a) => [a.id, a]));
  const violations = [];
  for (const def of stageList) {
    if (def.actor.human) continue;
    for (const agentId of actorsAt(def, service)) {
      const capability = capabilityFor(def, service, agentId);
      const res = canPerform(byId[agentId], capability);
      if (!res.ok) violations.push({ stageId: def.id, agentId, capability, reason: res.reason });
    }
  }
  return violations;
}

/**
 * Build the plan for a request.
 * @returns {{
 *   serviceId, evidence, requiredDocuments, attachedDocuments, missingInformation,
 *   disciplines:[{agentId,role,capability,reason}], extras:[{agentId,reason}], violations, warnings
 * }}
 */
export function planTask({ request, service, agentList = allAgents, stageList = stageDefs, maxExtras = maxExtraConsultants }) {
  const byId = Object.fromEntries(agentList.map((a) => [a.id, a]));
  const atts = request.attachments || [];
  const evidence = evidenceLevel(atts);
  const names = request.documents || atts.map((a) => a.name);

  const missingInformation = [];
  if (evidence === 'none') missingInformation.push('لا توجد مرفقات: ستقتصر المراجعة على وصف الطلب، ولن تُراجَع أي وثيقة فعلياً.');
  if (evidence === 'names-only') missingInformation.push('المرفقات معروفة بأسمائها فقط ولا يتاح محتواها للتحليل (استخدم صور/PDF أو Word/Excel/DXF).');
  const required = service.requiredInputs || [];
  if (required.length && names.length < required.length) {
    missingInformation.push(`الخدمة تتطلب ${required.length} وثائق (${required.join('، ')})؛ المرفق ${names.length} فقط — تحقق من اكتمالها.`);
  }

  const disciplines = [];
  const seen = new Set();
  const add = (agentId, role, reason) => {
    if (seen.has(agentId)) return;
    seen.add(agentId);
    disciplines.push({ agentId, role, capability: (service.assignments || {})[agentId] || 'advisory-input', reason });
  };
  add(service.primary, 'primary', 'التخصص الرئيسي للخدمة');
  service.supporting.forEach((id) => add(id, 'supporting', 'تخصص داعم محدد للخدمة'));

  // Disciplines the request text itself names — consulted, capped, permission-checked.
  const fixed = fixedStageAgents(stageList);
  const extras = [];
  for (const id of mentionedAgents(request.description || '')) {
    if (extras.length >= maxExtras) break;
    const a = byId[id];
    if (!a || seen.has(id) || fixed.has(id) || a.role !== 'specialist') continue;
    if (!canPerform(a, 'advisory-input').ok) continue;
    seen.add(id);
    extras.push({ agentId: id, reason: 'ذُكر تخصصه في وصف الطلب' });
    disciplines.push({ agentId: id, role: 'consulted', capability: 'advisory-input', reason: 'ذُكر تخصصه في وصف الطلب' });
  }

  const plan = {
    serviceId: service.id, evidence,
    requiredDocuments: required, attachedDocuments: names,
    missingInformation, disciplines, extras, violations: [], warnings: [],
  };
  plan.violations = checkPermissions(effectiveService(service, plan), { agentList, stageList });
  return plan;
}
