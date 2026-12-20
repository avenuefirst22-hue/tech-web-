// ─────────────────────────────────────────────────────────────
// Backend logic for real agents. Node only (Vite dev middleware locally,
// Vercel functions in production). API keys live HERE, never in the browser.
// The browser sends ids + facts; this file rebuilds everything that matters
// from the same config files the UI uses, and does NOT trust the client for:
//   * which capability an agent is exercising (derived from workflow + service),
//   * which documents had readable content (derived from what actually arrived),
//   * which provider/model runs (derived from agent config + env).
//
// ops:  step | chat | collab | transcribe
// Providers: openai (default for every agent) and anthropic (opt-in per agent
// via agent.provider, or globally via AGENT_PROVIDER_OVERRIDE=anthropic).
// ─────────────────────────────────────────────────────────────
import { agents } from '../src/config/agents.js';
import { services } from '../src/config/services.js';
import { clients, projects, priorities } from '../src/config/demo.js';
import { stages } from '../src/config/workflow.js';
import { canPerform, capabilityFor } from '../src/agents/permissions.js';
import { capabilities } from '../src/agents/capabilities.js';
import { REPORT_SCHEMA, ANSWER_SCHEMA, buildManifest, normalizeReport, renderReport } from '../src/engine/report.js';
import { loadAgent, validateInstructions } from './agentLoader.js';
import { systemPrompt, stagePrompt, answerPrompt } from './prompt.js';
import * as openai from './providers/openai.js';
import * as anthropic from './providers/anthropic.js';
import { ProviderError, acceptFiles, clip, scrub } from './providers/common.js';

const agentById = Object.fromEntries(agents.map((a) => [a.id, a]));
const serviceById = Object.fromEntries(services.map((s) => [s.id, s]));
const projectById = Object.fromEntries(projects.map((p) => [p.id, p]));
const clientById = Object.fromEntries(clients.map((c) => [c.id, c]));
const priorityById = Object.fromEntries(priorities.map((p) => [p.id, p]));
const stageById = Object.fromEntries(stages.map((s) => [s.id, s]));

export const PROVIDERS = { openai, anthropic };

/** Which provider runs this agent: explicit request > global override > the agent's own setting. */
export function providerName(agent, env, requested) {
  if (requested && PROVIDERS[requested]) return requested;
  if (env.AGENT_PROVIDER_OVERRIDE && PROVIDERS[env.AGENT_PROVIDER_OVERRIDE]) return env.AGENT_PROVIDER_OVERRIDE;
  return PROVIDERS[agent.provider] ? agent.provider : 'openai';
}

let problemsCache = null;
const instructionProblems = () => (problemsCache ||= validateInstructions(agents));

/**
 * What the browser may rely on. Live agents are reported only to an
 * authorised caller, and ONLY while every agent's instruction file is valid
 * (live execution is never switched on with a half-finished configuration).
 */
export function health(env, auth = { ok: true }) {
  const problems = instructionProblems();
  const ok = auth.ok && problems.length === 0;
  const map = Object.fromEntries(agents.map((a) => {
    const p = providerName(a, env);
    return [a.id, ok && PROVIDERS[p].configured(env) ? p : null];
  }));
  const active = [...new Set(Object.values(map).filter(Boolean))];
  return {
    openai: ok && openai.configured(env), anthropic: ok && anthropic.configured(env),
    live: active.length > 0, providers: active, agents: map,
    configProblems: problems.map((p) => `${p.agentId}: ${p.message}`),
  };
}

/** Run one provider call with the agent's provider/model; returns { text, usage, model, provider }. */
async function run(agent, env, args, deps, requested) {
  const name = providerName(agent, env, requested);
  const prov = PROVIDERS[name];
  if (!prov.configured(env)) throw new ProviderError('config', `المزوّد «${name}» غير مُهيّأ على الخادم`);
  const model = prov.modelFor(agent, env);
  if (!model) throw new ProviderError('config', `لم يُحدَّد نموذج للمزوّد «${name}»`);
  return prov.call({ env, model, ...args }, deps[name] || deps);
}

function parseJson(text) {
  try { return JSON.parse(text); } catch {
    throw new ProviderError('invalid-json', 'رد النموذج ليس JSON صالحاً', { recoverable: false });
  }
}

const sanitizeExcerpts = (e) => (Array.isArray(e) ? e : []).slice(0, 8)
  .map((x) => ({ name: clip(String(x?.name || ''), 120), text: clip(String(x?.text || ''), 4000) })).filter((x) => x.name);

/** One stage of a task → structured report. */
async function step(body, env, deps) {
  const agent = agentById[body.agentId];
  const service = serviceById[body.serviceId];
  const stage = stageById[body.stageId];
  const project = projectById[body.projectId];
  if (!agent || !service || !stage || !project) throw new ProviderError('bad-request', 'agent/service/stage/project غير معروف');

  // Permission: derived HERE, never taken from the client.
  const cap = capabilityFor(stage, service, agent.id);
  const allowed = canPerform(agent, cap);
  if (!allowed.ok) throw new ProviderError('forbidden', allowed.reason);

  // Only agents that take part in this task may be called: fixed stage actors, the service's agents,
  // or a discipline the Chief's plan pulled in because the request named it.
  const takesPart = stage.actor?.agent === agent.id || [service.primary, ...service.supporting].includes(agent.id)
    || (Array.isArray(body.plan?.disciplines) && body.plan.disciplines.some((d) => d?.agentId === agent.id));
  if (!takesPart) throw new ProviderError('forbidden', `«${agent.name}» ليس مشاركاً في هذه المهمة`);

  const loaded = loadAgent(agent);
  const files = acceptFiles(body.files);
  const excerpts = sanitizeExcerpts(body.excerpts);
  const manifest = buildManifest({ documents: body.documents, files, excerpts });
  const participants = [service.primary, ...service.supporting].filter((id) => id !== agent.id && agentById[id])
    .map((id) => ({ id, name: agentById[id].short }));
  const user = stagePrompt({ ...body, excerpts }, {
    service, project, client: clientById[project.clientId], priority: priorityById[body.priority], stage,
    manifest, filesAttached: files, participants, stagesById: stageById,
  });

  const r = await run(agent, env, {
    system: systemPrompt(agent, loaded, 'report'), user, files, schema: REPORT_SCHEMA, schemaName: 'stage_report',
  }, deps, body.provider);

  const report = normalizeReport(parseJson(r.text), { manifest, selfId: agent.id });
  return {
    summary: report.summary, speech: report.speech || report.summary,
    output: renderReport(report, { compact: true }),
    report, requests: report.collaborationRequests,
    usage: r.usage, model: r.model, provider: r.provider, attempts: r.attempts, capability: cap,
  };
}

/** Agent-to-agent answer (the broker in the engine decides who may ask whom). */
async function collab(body, env, deps) {
  const to = agentById[body.agentId];
  const from = agentById[body.from];
  if (!to || !from || to.id === from.id) throw new ProviderError('bad-request', 'طرفا التعاون غير صالحين');
  const allowed = canPerform(to, 'advisory-input');
  if (!allowed.ok) throw new ProviderError('forbidden', allowed.reason);
  const files = [];
  const manifest = buildManifest({ documents: body.documents, files, excerpts: [] });
  const user = answerPrompt(body, { from, to, task: clip(String(body.taskNote || ''), 300), manifest });
  const r = await run(to, env, {
    system: systemPrompt(to, loadAgent(to), 'answer'), user, schema: ANSWER_SCHEMA, schemaName: 'agent_answer', maxTokens: 900,
  }, deps, body.provider);
  const a = parseJson(r.text);
  return {
    answer: clip(String(a.answer || ''), 800), resolved: a.resolved === true,
    followUp: clip(String(a.followUpQuestion || ''), 400), speech: clip(String(a.speech || ''), 90),
    usage: r.usage, model: r.model, provider: r.provider,
  };
}

async function chat(body, env, deps) {
  const agent = agentById[body.agentId];
  if (!agent) throw new ProviderError('bad-request', 'unknown agent');
  const history = (body.history || []).slice(-8).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: clip(String(m.text || ''), 600) }));
  const r = await run(agent, env, {
    system: systemPrompt(agent, loadAgent(agent), 'chat') + (body.taskNote ? `\nالسياق: ${clip(String(body.taskNote), 200)}` : ''),
    user: clip(String(body.message || ''), 800), history, maxTokens: 700,
  }, deps, body.provider);
  return { reply: r.text, usage: r.usage, model: r.model, provider: r.provider };
}

/** Voice note -> text (OpenAI transcription). body.audio is a data: URL. */
async function transcribe(body, env) {
  const m = /^data:(audio\/[\w.+-]+)(?:;[^,]*)?;base64,(.+)$/s.exec(String(body.audio || ''));
  if (!m) throw new ProviderError('bad-request', 'invalid audio');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > 3 * 1024 * 1024) throw new ProviderError('bad-request', 'audio too large');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: m[1] }), clip(String(body.filename || 'voice.webm'), 60));
  form.append('model', env.OPENAI_MODEL_TRANSCRIBE || 'gpt-4o-mini-transcribe');
  form.append('language', 'ar');
  const res = await fetch(`${env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/audio/transcriptions`, {
    method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new ProviderError('server', `OpenAI ${res.status}: ${clip(scrub(await res.text()), 200)}`);
  return { text: String((await res.json()).text || '') };
}

/**
 * body.op = 'step' | 'chat' | 'collab' | 'transcribe'.
 * Returns a JSON-serialisable object, or throws (ProviderError carries code + recoverable).
 * `deps` ({ openai:{fetchImpl,sleep}, anthropic:{createClient,sleep} }) exists for tests.
 */
export async function handle(body, env, deps = {}) {
  if (body.op === 'transcribe') {
    if (!env.OPENAI_API_KEY) throw new ProviderError('config', 'OPENAI_API_KEY is not set');
    return transcribe(body, env);
  }
  if (body.op === 'chat') return chat(body, env, deps);
  if (body.op === 'collab') return collab(body, env, deps);
  if (body.op === 'step' || body.op === undefined) return step(body, env, deps);
  throw new ProviderError('bad-request', `op غير معروف: ${body.op}`);
}

/** HTTP status + body for an error, shared by the dev middleware and the Vercel function. */
export function errorResponse(e) {
  const code = e?.code || 'unknown';
  const status = { config: 503, auth: 502, forbidden: 403, 'bad-request': 400 }[code] || (e?.recoverable ? 503 : 500);
  return { status, body: { error: scrub(e?.message || e), code, recoverable: !!e?.recoverable } };
}

export { capabilities };
