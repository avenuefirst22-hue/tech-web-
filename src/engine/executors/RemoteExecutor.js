// ─────────────────────────────────────────────────────────────
// RemoteExecutor — runs a stage on a real model through the backend
// (/api/agent → server/agentHandler.js). No API key here; the browser only
// sends ids and facts. Provider/model are chosen per agent in agents.js.
// ─────────────────────────────────────────────────────────────

import { authHeaders } from '../../lib/supabase.js';

async function post(endpoint, body) {
  // The session token proves to the server that a signed-in supervisor is calling.
  const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// Only these stages receive the actual image/PDF content (to save credit and request size).
const FILE_STAGES = new Set(['execution', 'review']);
const EXCERPT_STAGES = new Set(['scope', 'governance', 'execution', 'review', 'revision', 'compliance']);
const SEND_LIMIT = 3 * 1024 * 1024;

export class RemoteExecutor {
  constructor({ endpoint = '/api/agent' } = {}) { this.endpoint = endpoint; }

  /** Facts the server turns into a prompt (it also reads the same config files). */
  payload(input, agentId) {
    const { task, stage, service, project, priority, previous, documents, supervisorNote } = input;
    const attached = documents.filter((d) => d.taskId === task.id).map((d) => ({ code: d.code, title: d.title, type: d.type }));
    const library = documents.filter((d) => d.project === project.code && d.source !== 'request').slice(0, 6)
      .map((d) => ({ code: d.code, title: d.title, type: d.type }));
    // Images and PDFs the user attached (voice notes are transcribed into the description instead).
    let files = [];
    if (FILE_STAGES.has(stage.id)) {
      let total = 0;
      for (const a of task.request.attachments || []) {
        if ((a.kind !== 'image' && a.kind !== 'pdf') || !a.dataUrl || total + a.size > SEND_LIMIT) continue;
        total += a.size;
        files.push({ name: a.name, mime: a.mime || (a.kind === 'pdf' ? 'application/pdf' : ''), data: a.dataUrl });
      }
    }
    // Text read out of imported Word / Excel / CAD files (kept short; the server caps it again).
    const excerpts = (task.request.attachments || []).filter((a) => a.extracted).slice(0, 4).map((a) => ({ name: a.name, text: a.extracted.slice(0, 4000) }));
    return {
      files, excerpts: EXCERPT_STAGES.has(stage.id) ? excerpts : [],
      op: 'step', agentId, stageId: stage.id, taskId: task.id,
      serviceId: service.id, projectId: project.id, priority: priority.id,
      description: task.request.description, documents: [...attached, ...library],
      previous, supervisorNote,
    };
  }

  async execute(input) {
    const { stage, actors, ctx } = input;
    if (stage.kind === 'collab') {
      // One call per specialist, in parallel — each answers as its own agent.
      actors.forEach((a) => ctx.say(a.id, 'أراجع الملاحظات…'));
      const results = await Promise.all(actors.map((a) => post(this.endpoint, this.payload(input, a.id))));
      results.forEach((r, i) => ctx.say(actors[i].id, r.speech));
      return {
        summary: `اجتماع تنسيق: ${actors.length} تخصصات`,
        output: results.map((r, i) => `- **${actors[i].name}:** ${r.summary}\n\n${r.output}`).join('\n\n'),
      };
    }
    const actor = actors[0];
    ctx.say(actor.id, 'جارٍ التحليل…');
    const r = await post(this.endpoint, this.payload(input, actor.id));
    ctx.say(actor.id, r.speech);
    return { summary: r.summary, output: r.output };
  }

  async reply({ agent, message, task, history }) {
    const r = await post(this.endpoint, {
      op: 'chat', agentId: agent.id, message, history: history || [],
      taskNote: task ? `تعمل الآن على المهمة ${task.id}.` : '',
    });
    return r.reply;
  }
}
