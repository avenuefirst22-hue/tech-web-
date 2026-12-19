// ─────────────────────────────────────────────────────────────
// ClaudeExecutor — STUB. Not wired in Phase 1 (nothing calls the API).
// Same contract as SimulatedExecutor (see Executor.js), so switching is a
// one-line change in src/engine/index.js.
//
// TODO (Phase 2) — keep API keys OFF the browser:
//   1. Create a backend endpoint (Vercel function / Supabase Edge Function /
//      n8n webhook) e.g. POST /api/agent-step that holds ANTHROPIC_API_KEY.
//   2. In execute(): build a prompt from
//        - agent.instructions  (system prompt, from config/agents.js)
//        - stage + service.acceptance + service.standards
//        - input.previous      (earlier stage outputs)
//        - input.documents     (retrieved library docs; later: Supabase Storage / RAG)
//      and call the endpoint. Ask for JSON { summary, output } (use tool use /
//      structured output so the shape is guaranteed).
//   3. Stream partial text to ctx.say() so bubbles still appear while the
//      model is thinking. ctx.wait() is not needed — real latency replaces it.
//   4. Use stronger models for review/compliance stages, cheaper ones for
//      intake/assignment. Persist every call (prompt, response, tokens) for audit.
//   5. Supervisor approval stays human — the engine never auto-approves.
//   6. Set `simulated` to false ONLY when real calls are made; the UI badge
//      reads this flag, so it will stop saying "DEMO · SIMULATED" automatically.
// ─────────────────────────────────────────────────────────────
import { Executor } from './Executor.js';

export class ClaudeExecutor extends Executor {
  constructor({ endpoint = '/api/agent-step' } = {}) {
    super();
    this.endpoint = endpoint;
  }

  get simulated() { return false; }

  async execute(/* input */) {
    // TODO: const res = await fetch(this.endpoint, { method: 'POST', body: JSON.stringify({...}) });
    throw new Error('ClaudeExecutor is not implemented yet (Phase 2).');
  }

  async reply(/* { agent, message, task } */) {
    // TODO: chat endpoint with agent.instructions as the system prompt.
    throw new Error('ClaudeExecutor is not implemented yet (Phase 2).');
  }
}
