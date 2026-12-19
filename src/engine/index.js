// Single place that decides which executor runs the office.
// RoutingExecutor = simulated unless the backend reports an API key
// (see .env.example). Add `provider: 'anthropic'` agents later via server/agentHandler.js.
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
