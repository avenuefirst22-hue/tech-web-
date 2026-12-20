// ─────────────────────────────────────────────────────────────
// ClaudeExecutor — runs agents on Anthropic Claude, through the secure backend.
//
// There is NO key and NO Anthropic SDK in the browser. This class is the same
// contract as every executor (Executor.js) with one difference: every call
// asks the server for provider "anthropic". The server (server/providers/
// anthropic.js) then uses ANTHROPIC_API_KEY + ANTHROPIC_MODEL, applies its own
// retry/backoff and per-attempt timeout, and returns token usage.
//
// Most deployments do NOT need to instantiate this directly: the default
// RoutingExecutor asks the server which provider each agent uses
// (agent.provider in src/agents/<agent>/agent.js, or AGENT_PROVIDER_OVERRIDE
// in .env). Use ClaudeExecutor when you want "Claude for everything" from the
// client side, e.g.   new RoutingExecutor({ remote: new ClaudeExecutor() }).
//
// It never becomes active by itself: nothing imports it by default, and the
// server refuses the provider unless ANTHROPIC_API_KEY and ANTHROPIC_MODEL are set.
// ─────────────────────────────────────────────────────────────
import { RemoteExecutor } from './RemoteExecutor.js';

export class ClaudeExecutor extends RemoteExecutor {
  constructor(opts = {}) {
    super({ ...opts, provider: 'anthropic' });
    this.label = 'CLAUDE';
  }
}
