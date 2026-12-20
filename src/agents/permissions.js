// ─────────────────────────────────────────────────────────────
// Permission checks — pure functions, used by the orchestrator (browser) and
// the server. An agent may perform a capability only if it is in the agent's
// allowedTasks AND not in restrictedTasks. Restrictions always win.
// ─────────────────────────────────────────────────────────────
import { capabilities, FORBIDDEN_FOR_AGENTS } from './capabilities.js';

/** @returns {{ok:boolean, reason?:string}} */
export function canPerform(agent, capability) {
  if (!agent) return { ok: false, reason: 'وكيل غير معروف' };
  if (!capability) return { ok: false, reason: 'لم تُحدَّد المهمة المطلوبة' };
  if (!(capability in capabilities)) return { ok: false, reason: `مهمة غير معرّفة: ${capability}` };
  if (FORBIDDEN_FOR_AGENTS.includes(capability)) return { ok: false, reason: 'هذه الصلاحية للمشرف الفني وحده' };
  if ((agent.restrictedTasks || []).includes(capability)) return { ok: false, reason: `«${agent.name}» ممنوع من: ${capabilities[capability]}` };
  if (!(agent.allowedTasks || []).includes(capability)) return { ok: false, reason: `«${agent.name}» غير مخوّل بـ: ${capabilities[capability]}` };
  return { ok: true };
}

/** Capability an agent performs at a stage of a service, or null. */
export function capabilityFor(stage, service, agentId) {
  const needs = stage.needs;
  if (!needs) return null;
  if (needs === '$assignment') return (service.assignments || {})[agentId] || 'advisory-input';
  return needs;
}
