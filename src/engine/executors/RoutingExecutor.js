// ─────────────────────────────────────────────────────────────
// RoutingExecutor — what the app actually uses.
//
//   • No provider configured (or server unreachable, or login required)
//       → everything simulated, badge "DEMO · SIMULATED".
//   • Provider configured → each AGENT runs live on its own provider
//     (health.agents[agentId], decided by the server). Mechanical stages
//     (llm:false in workflow.js) stay simulated.
//   • A live call that fails (timeout, quota, refusal, invalid JSON, forbidden…)
//     is replaced by simulated text that is VISIBLY labelled as a fallback and
//     reported as an error — never passed off as real AI work.
//   • Agent-to-agent answers are different: a failed live answer becomes
//     "unresolved" (so it reaches the supervisor) instead of an invented reply.
//
// A per-task call cap protects your credit from loops.
// Every result carries `source`: 'live' | 'simulated' | 'fallback'.
// ─────────────────────────────────────────────────────────────
import { Executor } from './Executor.js';
import { SimulatedExecutor } from './SimulatedExecutor.js';
import { RemoteExecutor } from './RemoteExecutor.js';
import { authHeaders } from '../../lib/supabase.js';

const WHY = {
  timeout: 'انتهت مهلة النموذج', 'rate-limit': 'تجاوز حد الطلبات لدى المزوّد', auth: 'رُفض المفتاح لدى المزوّد',
  refusal: 'رفض النموذج الطلب', truncated: 'انقطع رد النموذج', 'invalid-json': 'رد النموذج غير صالح',
  forbidden: 'الصلاحية غير مسموحة لهذا الوكيل', config: 'المزوّد غير مُهيّأ', network: 'تعذر الاتصال بالمزوّد', cap: 'تجاوز حد الاستدعاءات للمهمة',
};
const whyOf = (e) => WHY[e?.code] || 'تعذر الاتصال بالنموذج';

/** A live stage failed. The engine stops the task and asks the supervisor: retry, switch to demo, or cancel. */
export class LiveExecutionError extends Error {
  constructor(message, { code = 'error', recoverable = false, agentId = null } = {}) { super(message); this.name = 'LiveExecutionError'; this.code = code; this.recoverable = recoverable; this.agentId = agentId; }
}

export class RoutingExecutor extends Executor {
  /**
   * @param onLiveFailure 'halt' (default, Phase 4): a failed live call stops the task and is reported — nothing is substituted.
   *                      'fallback': legacy behaviour (labelled simulated text); kept only for tests / explicit opt-in.
   */
  constructor({ maxCallsPerTask = 40, remote, sim, fetchImpl, onLiveFailure = 'halt' } = {}) {
    super();
    this.onLiveFailure = onLiveFailure;
    this.sim = sim || new SimulatedExecutor();
    this.remote = remote || new RemoteExecutor({ fetchImpl });
    this.fetchImpl = fetchImpl;
    this.live = false;
    this.label = '';
    this.agentProviders = {};   // agentId -> 'openai' | 'anthropic' | null
    this.providers = [];
    this.configProblems = [];
    this.calls = {};
    this.maxCallsPerTask = maxCallsPerTask;
  }

  /** Document-library retrieval for live agents (see src/documents/agentContext.js). */
  setKnowledge(fn) { this.remote.setKnowledge?.(fn); }

  get simulated() { return !this.live; }

  /** Ask the backend which agents have a configured provider. */
  async init() {
    try {
      const f = this.fetchImpl || fetch;
      const h = await (await f('/api/health', { headers: await authHeaders() })).json();
      this.live = !!h.live || !!h.openai;
      this.agentProviders = h.agents || {};
      this.providers = h.providers || (h.openai ? ['openai'] : []);
      this.configProblems = h.configProblems || [];
      this.label = this.live ? 'AI AGENT' : '';
    } catch { this.live = false; this.agentProviders = {}; this.providers = []; }
    return this.live;
  }

  /** True when this agent has a configured provider (all agents, if the server did not report per-agent info). */
  isLive(agentId) {
    if (!this.live) return false;
    return Object.keys(this.agentProviders).length ? !!this.agentProviders[agentId] : true;
  }

  count(taskId, n = 1) { return (this.calls[taskId] = (this.calls[taskId] || 0) + n); }

  async execute(input) {
    const { task, stage, actors } = input;
    // The supervisor explicitly chose demo mode for this task after a live failure: simulated, and labelled as such.
    if (input.demoMode) return this.demo(input);
    if (!this.live || stage.llm === false) return this.sim.execute(input);
    const halt = (why, e, recoverable = false) => { throw new LiveExecutionError(why, { code: e?.code || 'error', recoverable: recoverable || !!e?.recoverable, agentId: actors[0]?.id }); };
    if (!actors.every((a) => this.isLive(a.id))) {
      if (this.onLiveFailure === 'halt') halt('لا مزوّد مُهيّأ لأحد الوكلاء المطلوبين لهذه المرحلة', { code: 'config' });
      return this.fallback(input, 'لا مزوّد مُهيّأ لأحد الوكلاء', { code: 'config' }, false);
    }
    if (this.count(task.id, actors.length) > this.maxCallsPerTask) {
      if (this.onLiveFailure === 'halt') halt(WHY.cap, { code: 'cap' });
      return this.fallback(input, WHY.cap, { code: 'cap' });
    }
    try {
      return await this.remote.execute(input);
    } catch (e) {
      console.warn('[agent] model call failed:', e.code || '', e.message);
      if (this.onLiveFailure === 'halt') halt(whyOf(e), e);
      return this.fallback(input, whyOf(e), e);
    }
  }

  /** Simulated text chosen EXPLICITLY by the supervisor for this task (never automatic). */
  async demo(input) {
    const r = await this.sim.execute(input);
    return { ...r, source: 'simulated', summary: `(محاكاة بقرار المشرف) ${r.summary}`, output: `> ⚠ محاكاة: حوَّل المشرف هذه المهمة إلى وضع العرض بعد فشل المزوّد الحقيقي.\n\n${r.output}` };
  }

  /** Simulated text, clearly labelled. `isError=false` for "not configured" (not a failure). */
  async fallback(input, why, err, isError = true) {
    const r = await this.sim.execute(input);
    return {
      ...r, source: 'fallback',
      summary: `(محاكاة — ${why}) ${r.summary}`,
      output: `> ⚠ محتوى محاكى: ${why}.\n\n${r.output}`,
      ...(isError ? { error: { message: why, code: err?.code || 'error' } } : {}),
    };
  }

  async answer(input) {
    const { req, task } = input;
    if (!this.live) return this.sim.answer(input);
    if (!this.isLive(req.to)) return { answer: 'لا مزوّد مُهيّأ لهذا الوكيل — تعذر الحصول على رد.', resolved: false, followUp: '', source: 'fallback', error: { message: 'لا مزوّد مُهيّأ', code: 'config' } };
    if (task && this.count(task.id) > this.maxCallsPerTask) return { answer: `${WHY.cap} — تعذر الحصول على رد.`, resolved: false, followUp: '', source: 'fallback', error: { message: WHY.cap, code: 'cap' } };
    try { return await this.remote.answer(input); } catch (e) {
      console.warn('[agent] collab call failed:', e.code || '', e.message);
      return { answer: `تعذر الحصول على رد (${whyOf(e)}).`, resolved: false, followUp: '', source: 'fallback', error: { message: whyOf(e), code: e.code || 'error' } };
    }
  }

  async reply(input) {
    if (!this.live) return this.sim.reply(input);
    if (!this.isLive(input.agent.id)) return '⚠ لا مزوّد مُهيّأ لهذا الوكيل في الوضع الحي — لا رد.';
    try { return await this.remote.reply(input); } catch (e) {
      if (this.onLiveFailure === 'fallback') return this.sim.reply(input);
      return `⚠ تعذر الرد من النموذج الحقيقي (${whyOf(e)}). لم يُستبدل برد محاكى — أعد المحاولة.`;
    }
  }
}
