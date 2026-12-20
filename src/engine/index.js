// Single place that decides which executor runs the office.
// RoutingExecutor = simulated unless the backend reports an API key
// (see .env.example). Providers are chosen per agent on the SERVER:
// agent.provider in src/agents/<agent>/agent.js, or AGENT_PROVIDER_OVERRIDE in .env.
import { WorkflowEngine } from './WorkflowEngine.js';
import { RoutingExecutor } from './executors/RoutingExecutor.js';

import { library } from '../documents/library.js';
import { libraryExcerpts } from '../documents/agentContext.js';
import { agentById } from './layout.js';

const executor = new RoutingExecutor();
// Live agents read the project library AS themselves (their own collections + documents assigned to them).
executor.setKnowledge(({ agentId, task, project, service }) =>
  libraryExcerpts(library.store, { agent: agentById[agentId], projectId: project.id, query: `${task.request.description || ''} ${service.name} ${service.deliverable}` }));
export const engine = new WorkflowEngine({ executor });
engine.setHealthProvider((projectId) => library.store.health(projectId));

/** Re-check whether live agents are available (called again after the supervisor signs in). */
export async function refreshLive() {
  await executor.init();
  engine.refreshMode();
}
refreshLive();
