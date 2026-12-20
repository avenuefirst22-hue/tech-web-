// ─────────────────────────────────────────────────────────────
// RemoteExecutor — runs a stage on a real model through the backend
// (/api/agent → server/agentHandler.js). No API key here; the browser only
// sends ids and facts. Which provider/model runs is decided by the server
// from agent config + env (src/agents/<agent>/agent.js, .env).
//
// Every call has a client-side timeout. Errors keep the server's `code` and
// `recoverable` flag so the router above can label what happened.
// ─────────────────────────────────────────────────────────────
import { Executor } from './Executor.js';
import { authHeaders } from '../../lib/supabase.js';

// Only these stages receive the actual image/PDF content (to save credit and request size).
const FILE_STAGES = new Set(['execution', 'review']);
const EXCERPT_STAGES = new Set(['scope', 'governance', 'execution', 'review', 'revision', 'compliance']);
const SEND_LIMIT = 3 * 1024 * 1024;

const sumUsage = (list) => list.reduce((a, u) => ({ inputTokens: a.inputTokens + (u?.inputTokens || 0), outputTokens: a.outputTokens + (u?.outputTokens || 0) }), { inputTokens: 0, outputTokens: 0 });

export class RemoteExecutor extends Executor {
  /**
   * @param {object} o
   * @param {string} [o.provider]   pin a provider for every call ('openai'|'anthropic'); default: server decides per agent
   * @param {number} [o.timeoutMs]  overall client-side limit per call (the server also has its own, with retries)
   * @param {Function} [o.fetchImpl] injectable for tests
   */
  constructor({ endpoint = '/api/agent', provider = null, timeoutMs = 150000, fetchImpl } = {}) {
    super();
    this.endpoint = endpoint; this.provider = provider; this.timeoutMs = timeoutMs; this.fetchImpl = fetchImpl;
    this.knowledge = null;
  }

  /** fn({ agentId, task, project, service, stage }) → [{ name, text }] — document-library retrieval for THIS agent (permission-filtered). */
  setKnowledge(fn) { this.knowledge = typeof fn === 'function' ? fn : null; }

  get simulated() { return false; }

  async post(body) {
    const f = this.fetchImpl || fetch;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await f(this.endpoint, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ ...body, ...(this.provider ? { provider: this.provider } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { code: data.code || `http-${res.status}`, recoverable: !!data.recoverable });
      return data;
    } catch (e) {
      if (e?.name === 'AbortError') throw Object.assign(new Error('انتهت مهلة الطلب من جهة المتصفح'), { code: 'timeout', recoverable: true });
      throw e;
    } finally { clearTimeout(timer); }
  }

  /** Facts the server turns into a prompt (it also reads the same config files). */
  payload(input, agentId) {
    const { task, stage, service, project, priority, previous, documents, supervisorNote } = input;
    const attached = documents.filter((d) => d.taskId === task.id).map((d) => ({ code: d.code, title: d.title, type: d.type }));
    const library = documents.filter((d) => d.project === project.code && d.source !== 'request').slice(0, 6)
      .map((d) => ({ code: d.code, title: d.title, type: d.type }));
    // Images and PDFs the user attached (voice notes are transcribed into the description instead).
    const files = [];
    if (FILE_STAGES.has(stage.id)) {
      let total = 0;
      for (const a of task.request.attachments || []) {
        if ((a.kind !== 'image' && a.kind !== 'pdf') || !a.dataUrl || total + a.size > SEND_LIMIT) continue;
        total += a.size;
        files.push({ name: a.name, mime: a.mime || (a.kind === 'pdf' ? 'application/pdf' : ''), data: a.dataUrl });
      }
    }
    // Text read out of imported Word / Excel / CAD files (kept short; the server caps it again).
    const imported = (task.request.attachments || []).filter((a) => a.extracted).slice(0, 4).map((a) => ({ name: a.name, text: a.extracted.slice(0, 4000) }));
    let fromLibrary = [];
    try { fromLibrary = EXCERPT_STAGES.has(stage.id) ? (this.knowledge?.({ agentId, task, project, service, stage }) || []) : []; } catch { fromLibrary = []; }
    const excerpts = [...fromLibrary, ...imported].slice(0, 8);
    const plan = task.plan ? { disciplines: task.plan.disciplines.map((d) => ({ agentId: d.agentId, role: d.role })), missingInformation: task.plan.missingInformation } : null;
    return {
      op: 'step', agentId, stageId: stage.id, taskId: task.id,
      files, excerpts: EXCERPT_STAGES.has(stage.id) ? excerpts : [],
      serviceId: service.id, projectId: project.id, priority: priority.id,
      description: task.request.description, documents: [...attached, ...library],
      previous, supervisorNote, plan,
    };
  }

  async execute(input) {
    const { stage, actors, ctx } = input;
    if (stage.kind === 'collab') {
      // One call per specialist, in parallel — each answers as its own agent.
      actors.forEach((a) => ctx.say(a.id, 'أراجع الملاحظات…'));
      const settled = await Promise.all(actors.map((a) => this.post(this.payload(input, a.id)).then((r) => ({ a, r }), (e) => ({ a, e }))));
      const ok = settled.filter((x) => x.r);
      if (!ok.length) throw settled[0].e;
      ok.forEach(({ a, r }) => ctx.say(a.id, r.speech));
      const failed = settled.filter((x) => x.e);
      return {
        summary: `اجتماع تنسيق: ${ok.length} تخصصات${failed.length ? ` (تعذر ${failed.length})` : ''}`,
        output: [
          ...ok.map(({ a, r }) => `- **${a.name}:** ${r.summary}\n\n${r.output}`),
          ...failed.map(({ a, e }) => `- **${a.name}:** ⚠ تعذر الحصول على رد (${e.code || 'error'}).`),
        ].join('\n\n'),
        reports: ok.map(({ a, r }) => ({ agentId: a.id, report: r.report })),
        requests: ok.flatMap(({ r }) => r.requests || []),
        usage: sumUsage(ok.map(({ r }) => r.usage)), provider: ok[0].r.provider, model: ok[0].r.model, source: 'live',
        ...(failed.length ? { error: { message: `تعذر ${failed.length} من ${settled.length} ردود`, code: failed[0].e.code || 'error', partial: true } } : {}),
      };
    }
    const actor = actors[0];
    ctx.say(actor.id, 'جارٍ التحليل…');
    const r = await this.post(this.payload(input, actor.id));
    ctx.say(actor.id, r.speech);
    return {
      summary: r.summary, output: r.output, reports: [{ agentId: actor.id, report: r.report }], requests: r.requests || [],
      usage: r.usage, provider: r.provider, model: r.model, source: 'live',
    };
  }

  /** One agent answers another agent's request (broker-approved upstream). */
  async answer({ req, task, documents = [] }) {
    const r = await this.post({
      op: 'collab', agentId: req.to, from: req.from, kind: req.kind, question: req.question, reason: req.reason,
      taskNote: task ? `${task.id}: ${task.request.description || ''}`.slice(0, 300) : '',
      documents: documents.filter((d) => task && d.taskId === task.id).map((d) => ({ code: d.code, title: d.title, type: d.type })),
    });
    return { answer: r.answer, resolved: r.resolved, followUp: r.followUp, speech: r.speech, usage: r.usage, provider: r.provider, model: r.model, source: 'live' };
  }

  async reply({ agent, message, task, history }) {
    const r = await this.post({
      op: 'chat', agentId: agent.id, message, history: history || [],
      taskNote: task ? `تعمل الآن على المهمة ${task.id}.` : '',
    });
    return r.reply;
  }
}
