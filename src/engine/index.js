// Single place that decides which executor runs the office.
// RoutingExecutor = simulated unless the backend reports an API key
// (see .env.example). Providers are chosen per agent on the SERVER:
// agent.provider in src/agents/<agent>/agent.js, or AGENT_PROVIDER_OVERRIDE in .env.
import { WorkflowEngine } from './WorkflowEngine.js';
import { RoutingExecutor } from './executors/RoutingExecutor.js';

const executor = new RoutingExecutor();
export const engine = new WorkflowEngine({ executor });

/** Re-check whether live agents are available (called again after the supervisor signs in). */
export async function refreshLive() {
  await executor.init();
  engine.refreshMode();
}
refreshLive();
