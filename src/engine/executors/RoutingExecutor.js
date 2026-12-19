// ─────────────────────────────────────────────────────────────
// RoutingExecutor — what the app actually uses.
//   • No server key (or server unreachable)  → everything simulated.
//   • Key present → model stages run live; mechanical stages (llm:false in
//     workflow.js) and any failed/over-budget call fall back to simulated
//     text, clearly prefixed so nothing fake passes as real.
// A per-task call cap protects your credit from loops.
// ─────────────────────────────────────────────────────────────
import { Executor } from './Executor.js';
import { SimulatedExecutor } from './SimulatedExecutor.js';
import { RemoteExecutor } from './RemoteExecutor.js';
import { authHeaders } from '../../lib/supabase.js';

export class RoutingExecutor extends Executor {
  constructor({ maxCallsPerTask = 40 } = {}) {
    super();
    this.sim = new SimulatedExecutor();
    this.remote = new RemoteExecutor();
    this.live = false;
    this.label = '';
    this.calls = {};
    this.maxCallsPerTask = maxCallsPerTask;
  }

  get simulated() { return !this.live; }

  /** Ask the backend whether a provider key is configured. */
  async init() {
    try {
      const h = await (await fetch('/api/health', { headers: await authHeaders() })).json();
      this.live = !!h.openai;
      this.label = this.live ? 'OPENAI' : '';
    } catch { this.live = false; }
    return this.live;
  }

  async execute(input) {
    const { task, stage } = input;
    if (!this.live || stage.llm === false) return this.sim.execute(input);
    const n = (this.calls[task.id] = (this.calls[task.id] || 0) + 1);
    if (n > this.maxCallsPerTask) return this.fallback(input, 'تجاوز حد الاستدعاءات للمهمة');
    try {
      return await this.remote.execute(input);
    } catch (e) {
      console.warn('[agent] model call failed:', e.message);
      return this.fallback(input, 'تعذر الاتصال بالنموذج');
    }
  }

  async fallback(input, why) {
    const r = await this.sim.execute(input);
    return { summary: `(محاكاة — ${why}) ${r.summary}`, output: `> ⚠ محتوى محاكى: ${why}.\n\n${r.output}` };
  }

  async reply(input) {
    if (!this.live) return this.sim.reply(input);
    try { return await this.remote.reply(input); } catch { return this.sim.reply(input); }
  }
}
