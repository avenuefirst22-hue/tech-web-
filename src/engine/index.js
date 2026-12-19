// Single place that decides which executor runs the office.
// RoutingExecutor = simulated unless the backend reports an API key
// (see .env.example). Add `provider: 'anthropic'` agents later via server/agentHandler.js.
import { WorkflowEngine } from './WorkflowEngine.js';
import { RoutingExecutor } from './executors/RoutingExecutor.js';

const executor = new RoutingExecutor();
export const engine = new WorkflowEngine({ executor });
executor.init().then(() => engine.refreshMode());
