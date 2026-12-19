// Pure helpers that turn workflow.js stage definitions into concrete agents
// for a given service. Used by the engine and by the New Request preview.
import { stages as stageDefs } from '../config/workflow.js';
import { services } from '../config/services.js';
import { agentById } from './layout.js';

export const serviceById = Object.fromEntries(services.map((s) => [s.id, s]));

/** Agent ids acting at a stage ([] for the human supervisor stage). */
export function actorIdsFor(def, service) {
  const a = def.actor;
  if (a.agent) return [a.agent];
  if (a.primary) return [service.primary];
  if (a.supporting) return [...service.supporting];
  return [];
}

/** Agents that physically gather in the room for a stage (collab includes the primary). */
export function participantIdsFor(def, service) {
  const ids = actorIdsFor(def, service);
  return def.kind === 'collab' ? [service.primary, ...ids] : ids;
}

/** Ordered preview: [{ stage, agents:[config] }] */
export function previewWorkflow(serviceId) {
  const service = serviceById[serviceId];
  return stageDefs.map((stage) => ({ stage, agents: actorIdsFor(stage, service).map((id) => agentById[id]) }));
}

/** Unique agents involved in a service, in order of first appearance. */
export function involvedAgents(serviceId) {
  const seen = new Set();
  const out = [];
  for (const { agents } of previewWorkflow(serviceId)) {
    for (const a of agents) if (!seen.has(a.id)) { seen.add(a.id); out.push(a); }
  }
  return out;
}
