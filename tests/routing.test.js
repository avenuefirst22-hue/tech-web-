// RoutingExecutor: live vs simulated, labelled fallback on failures, call cap, per-agent availability,
// Claude executor — all through a fake fetch (no network, no keys).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoutingExecutor } from '../src/engine/executors/RoutingExecutor.js';
import { ClaudeExecutor } from '../src/engine/executors/ClaudeExecutor.js';
import { RemoteExecutor } from '../src/engine/executors/RemoteExecutor.js';
import { agents } from '../src/config/agents.js';
import { reportObject } from './fixtures.js';
import { TEST_REQUEST, fastEngine, toApproval, waitFor } from './helpers.js';
import { normalizeReport } from '../src/engine/report.js';

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const err = (status, body) => ({ ok: false, status, json: async () => body });
const allAgents = (v) => Object.fromEntries(agents.map((a) => [a.id, v]));
const health = (live = true, over = {}) => ({ live, openai: live, providers: live ? ['openai'] : [], agents: allAgents(live ? 'openai' : null), configProblems: [], ...over });

/** fetch that serves /api/health and delegates /api/agent to `onAgent(body)` (returns a response). */
function fakeFetch({ h = health(), onAgent }) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (String(url).endsWith('/api/health')) return ok(h);
    const body = JSON.parse(init.body);
    calls.push(body);
    return onAgent(body);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

const liveStep = (body) => {
  const report = normalizeReport(reportObject({ collaborationRequests: [] }), { manifest: [], selfId: body.agentId });
  // one live agent-to-agent request: struct asks mep during the coordination stage
  const requests = body.stageId === 'collaboration' && body.agentId === 'struct'
    ? [{ from: 'struct', to: 'mep', kind: 'info', question: 'سؤال حي اختباري؟', reason: 'اختبار' }] : [];
  return ok({ summary: `ملخص حي اختباري (${body.stageId})`, speech: 'تم', output: 'مخرج حي اختباري', report, requests, usage: { inputTokens: 100, outputTokens: 40 }, provider: 'openai', model: 'test-model' });
};
const liveAnswer = () => ok({ answer: 'جواب حي اختباري', resolved: true, followUp: '', speech: 'تم', usage: { inputTokens: 20, outputTokens: 10 }, provider: 'openai', model: 'test-model' });
const handler = (body) => (body.op === 'collab' ? liveAnswer() : liveStep(body));

async function run(executor, fn) {
  const engine = fastEngine(executor);
  try { await executor.init(); engine.refreshMode(); await fn(engine); } finally { engine.dispose(); }
}

test('no provider configured → simulated everywhere; the badge flag says so', async () => {
  const fetchImpl = fakeFetch({ h: health(false), onAgent: () => { throw new Error('must not be called'); } });
  const ex = new RoutingExecutor({ fetchImpl });
  await run(ex, async (engine) => {
    assert.equal(ex.simulated, true);
    assert.equal(engine.getState().simulated, true);
    const id = await toApproval(engine);
    assert.ok(engine.getTask(id).stages.filter((s) => s.status === 'done').every((s) => s.source === 'simulated'));
    assert.equal(fetchImpl.calls.length, 0);
  });
});

test('server unreachable → simulated (never a half-live state)', async () => {
  const ex = new RoutingExecutor({ fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(await ex.init(), false);
  assert.equal(ex.simulated, true);
});

test('live: model stages run on the model; mechanical stages stay simulated; usage is tracked; deliverable says LIVE', async () => {
  const fetchImpl = fakeFetch({ onAgent: handler });
  const ex = new RoutingExecutor({ fetchImpl });
  await run(ex, async (engine) => {
    assert.equal(engine.getState().simulated, false);
    assert.equal(engine.getState().liveLabel, 'AI AGENT');
    assert.deepEqual(engine.getState().liveProviders, ['openai']);
    const id = await toApproval(engine);
    const t = engine.getTask(id);
    const by = Object.fromEntries(t.stages.map((s) => [s.id, s.source]));
    for (const s of ['scope', 'governance', 'execution', 'collaboration', 'review', 'revision', 'compliance']) assert.equal(by[s], 'live', s);
    for (const s of ['intake', 'retrieval', 'assignment']) assert.equal(by[s], 'simulated', `${s} is a mechanical stage`);
    assert.ok(t.usage.calls >= 7 && t.usage.inputTokens > 0);
    assert.equal(t.apiErrors, 0);
    assert.ok(t.stages.find((s) => s.id === 'execution').reports[0].report, 'structured report is kept on the stage');
    assert.ok(t.draft.markdown.includes('LIVE · AI AGENT'));
    assert.ok(!t.draft.markdown.includes('DEMO · SIMULATED'));
    assert.ok(t.draft.markdown.includes('| المصدر |'), 'the execution log shows the source of each stage');
    // the agent-to-agent request was answered by the live endpoint and logged on the task
    const asked = fetchImpl.calls.filter((c) => c.op === 'collab');
    assert.equal(asked.length, 1);
    assert.deepEqual([asked[0].from, asked[0].agentId], ['struct', 'mep']);
    assert.deepEqual(t.collab.map((m) => [m.from, m.to, m.status, m.source]), [['struct', 'mep', 'resolved', 'live']]);
    assert.ok(t.usage.calls >= 8, 'the answer call is counted too');
  });
});

test('live: payload carries what the server needs and nothing secret (no keys, no capability — the server derives it)', async () => {
  const fetchImpl = fakeFetch({ onAgent: handler });
  await run(new RoutingExecutor({ fetchImpl }), async (engine) => {
    await toApproval(engine);
    const step = fetchImpl.calls.find((c) => c.op === 'step' && c.stageId === 'execution');
    assert.equal(step.agentId, 'arch');
    assert.ok(step.plan.disciplines.length >= 4);
    assert.ok(!JSON.stringify(step).match(/api[_-]?key|sk-/i));
    assert.equal('capability' in step, false);
  });
});

test('legacy opt-in fallback (onLiveFailure: "fallback"): when the model call fails the stage is replaced by LABELLED simulated text and counted as an API error', async () => {
  const fetchImpl = fakeFetch({ onAgent: () => err(503, { error: 'تجاوز حد الطلبات', code: 'rate-limit', recoverable: true }) });
  await run(new RoutingExecutor({ fetchImpl, onLiveFailure: 'fallback' }), async (engine) => {
    const id = await toApproval(engine);
    const t = engine.getTask(id);
    const exec = t.stages.find((s) => s.id === 'execution');
    assert.equal(exec.source, 'fallback');
    assert.ok(exec.summary.startsWith('(محاكاة — تجاوز حد الطلبات لدى المزوّد)'));
    assert.ok(exec.output.includes('⚠ محتوى محاكى'));
    assert.ok(t.apiErrors >= 7, `api errors counted (${t.apiErrors})`);
    assert.ok(t.draft.markdown.includes('بعض المراحل في هذا المستند محاكاة'), 'the deliverable warns about it');
    assert.ok(t.draft.markdown.includes('محاكاة بسبب خطأ'));
    assert.ok(engine.getState().activity.some((a) => a.text.startsWith('⚠') && a.text.includes('استُبدل بمحتوى محاكى')));
    // a failed live ANSWER is never invented: it is unresolved and goes to the supervisor
    assert.ok(t.collab.length > 0 && t.collab.every((m) => m.status === 'unresolved'));
    assert.ok(t.escalations.length >= t.collab.length);
    assert.ok(t.collab.every((m) => m.source === 'fallback'));
  });
});

test('legacy opt-in fallback: forbidden / invalid-json / refusal / timeout are all labelled with their reason', async () => {
  for (const [code, text] of [['forbidden', 'الصلاحية غير مسموحة'], ['invalid-json', 'رد النموذج غير صالح'], ['refusal', 'رفض النموذج'], ['timeout', 'انتهت مهلة']]) {
    const fetchImpl = fakeFetch({ onAgent: () => err(code === 'forbidden' ? 403 : 500, { error: 'x', code }) });
    const ex = new RoutingExecutor({ fetchImpl, maxCallsPerTask: 99, onLiveFailure: 'fallback' });
    await ex.init();
    const engine = fastEngine(ex);
    try {
      engine.refreshMode();
      const id = engine.createTask(TEST_REQUEST);
      await waitFor(() => engine.getTask(id).stages.find((s) => s.id === 'scope').status === 'done');
      assert.ok(engine.getTask(id).stages.find((s) => s.id === 'scope').summary.includes(text), code);
    } finally { engine.dispose(); }
  }
});

test('legacy opt-in call cap: past the per-task limit the stage falls back instead of spending more', async () => {
  const fetchImpl = fakeFetch({ onAgent: handler });
  const ex = new RoutingExecutor({ fetchImpl, maxCallsPerTask: 2, onLiveFailure: 'fallback' });
  await run(ex, async (engine) => {
    const id = await toApproval(engine);
    const t = engine.getTask(id);
    assert.equal(fetchImpl.calls.filter((c) => c.op === 'step').length <= 2, true);
    assert.ok(t.stages.some((s) => s.source === 'fallback' && s.summary.includes('تجاوز حد الاستدعاءات')));
  });
});

test('legacy opt-in per-agent availability: an agent without a provider is simulated (and not counted as an error)', async () => {
  const h = health(true, { agents: { ...allAgents('openai'), arch: null } });
  const fetchImpl = fakeFetch({ h, onAgent: handler });
  await run(new RoutingExecutor({ fetchImpl, onLiveFailure: 'fallback' }), async (engine) => {
    const id = await toApproval(engine);
    const t = engine.getTask(id);
    const exec = t.stages.find((s) => s.id === 'execution'); // arch is the primary of a drawing review
    assert.equal(exec.source, 'fallback');
    assert.ok(exec.summary.includes('لا مزوّد مُهيّأ'));
    assert.equal(t.stages.find((s) => s.id === 'scope').source, 'live', 'other agents still run live');
    assert.equal(fetchImpl.calls.some((c) => c.stageId === 'execution'), false);
  });
});

test('config problems: the server refuses to go live and the engine logs why', async () => {
  const h = health(false, { configProblems: ['arch: ملف التعليمات فارغ'] });
  await run(new RoutingExecutor({ fetchImpl: fakeFetch({ h, onAgent: handler }) }), async (engine) => {
    assert.equal(engine.getState().simulated, true);
    assert.ok(engine.getState().activity.some((a) => a.text.includes('تشغيل الوكلاء الحقيقيين موقوف')));
  });
});

test('ClaudeExecutor: same contract, every call pinned to provider "anthropic", live (not simulated), usage returned', async () => {
  assert.equal(new ClaudeExecutor().simulated, false);
  assert.ok(new ClaudeExecutor() instanceof RemoteExecutor);
  const seen = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body); seen.push(body);
    return ok({ ...(await liveStep(body).json()), provider: 'anthropic', model: 'test-claude' });
  };
  const ex = new ClaudeExecutor({ fetchImpl });
  const input = {
    task: { id: 'T-001', request: { description: '[اختبار]', attachments: [] }, plan: null },
    stage: { id: 'execution', kind: 'work' }, actors: [{ id: 'arch', name: 'المهندس المعماري' }],
    service: { id: 'drawing-review' }, project: { id: 'p1', code: 'NDA' }, priority: { id: 'normal' },
    previous: {}, documents: [], supervisorNote: null, ctx: { say() {} },
  };
  const r = await ex.execute(input);
  assert.equal(seen[0].provider, 'anthropic');
  assert.equal(r.source, 'live');
  assert.equal(r.provider, 'anthropic');
  assert.deepEqual(r.usage, { inputTokens: 100, outputTokens: 40 });
});

test('RemoteExecutor: a hung request is cut off by the client-side timeout', async () => {
  const fetchImpl = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))));
  const ex = new RemoteExecutor({ fetchImpl, timeoutMs: 30 });
  await assert.rejects(ex.post({ op: 'chat' }), (e) => e.code === 'timeout' && e.recoverable);
});

// ── Phase 4: LIVE never silently falls back to SIMULATED ──────────
test('LIVE failure HALTS the task with the real error — nothing simulated is substituted; supervisor retries', async () => {
  let failing = true;
  const fetchImpl = fakeFetch({ onAgent: (b) => (failing ? err(503, { error: 'تجاوز حد الطلبات', code: 'rate-limit', recoverable: true }) : handler(b)) });
  await run(new RoutingExecutor({ fetchImpl }), async (engine) => {
    const id = engine.createTask(TEST_REQUEST);
    await waitFor(() => engine.getTask(id).status === 'failed', { label: 'task failed' });
    const t = engine.getTask(id);
    assert.equal(t.failure.stageId, 'scope');
    assert.equal(t.failure.code, 'rate-limit');
    assert.equal(t.failure.recoverable, true);
    assert.match(t.failure.message, /حد الطلبات/);
    assert.equal(t.stages.find((s) => s.id === 'scope').status, 'failed');
    assert.ok(t.stages.every((s) => s.source !== 'simulated' && s.source !== 'fallback' || s.status === 'pending' || ['intake', 'retrieval'].includes(s.id)), 'no simulated analytical content was produced');
    assert.equal(t.apiErrors >= 1, true);
    assert.deepEqual(engine.resolveFailure('NOPE', 'retry').ok, false);
    assert.equal(engine.resolveFailure(id, 'bogus').ok, false);
    failing = false;
    assert.equal(engine.resolveFailure(id, 'retry').ok, true);
    await waitFor(() => engine.getTask(id).status === 'awaiting_approval', { label: 'approval after retry' });
    const t2 = engine.getTask(id);
    assert.equal(t2.failure, null);
    assert.equal(t2.stages.find((s) => s.id === 'scope').source, 'live', 'after a successful retry the stage is real live work');
    assert.equal(t2.mode, null);
    assert.ok(engine.getState().activity.some((a) => a.text.includes('إعادة المحاولة')), 'the decision is in the audit feed');
  });
});

test('LIVE failure → supervisor explicitly switches THIS task to demo: simulated is labelled, deliverable says so', async () => {
  const fetchImpl = fakeFetch({ onAgent: () => err(500, { error: 'x', code: 'invalid-json' }) });
  await run(new RoutingExecutor({ fetchImpl }), async (engine) => {
    const id = engine.createTask(TEST_REQUEST);
    await waitFor(() => engine.getTask(id).status === 'failed');
    engine.resolveFailure(id, 'demo');
    // later stages also fail live? no — demo mode is per task, so every later stage is simulated and labelled
    await waitFor(() => engine.getTask(id).status === 'awaiting_approval', { label: 'approval in demo mode' });
    const t = engine.getTask(id);
    assert.equal(t.mode, 'demo');
    const scope = t.stages.find((s) => s.id === 'scope');
    assert.equal(scope.source, 'simulated');
    assert.match(scope.summary, /محاكاة بقرار المشرف/);
    assert.ok(t.draft.markdown.includes('محاكاة'), 'the deliverable is marked as simulated');
  });
});

test('LIVE failure → cancel: task becomes cancelled, agents are released', async () => {
  const fetchImpl = fakeFetch({ onAgent: () => err(500, { error: 'x', code: 'timeout' }) });
  await run(new RoutingExecutor({ fetchImpl }), async (engine) => {
    const id = engine.createTask(TEST_REQUEST);
    await waitFor(() => engine.getTask(id).status === 'failed');
    engine.resolveFailure(id, 'cancel');
    await waitFor(() => engine.getTask(id).status === 'cancelled', { label: 'cancelled' });
    await waitFor(() => Object.values(engine.getState().agents).every((a) => a.status === 'idle'), { label: 'agents idle' });
  });
});

test('LIVE: missing provider / call cap also halt (reported, never substituted); chat does not fake a reply', async () => {
  const h = health(true, { agents: { ...allAgents('openai'), arch: null } });
  const fetchImpl = fakeFetch({ h, onAgent: handler });
  const ex = new RoutingExecutor({ fetchImpl });
  await run(ex, async (engine) => {
    const id = engine.createTask(TEST_REQUEST);
    await waitFor(() => engine.getTask(id).status === 'failed', { label: 'config halt' });
    assert.equal(engine.getTask(id).failure.code, 'config');
    engine.resolveFailure(id, 'cancel');
    await waitFor(() => engine.getTask(id).status === 'cancelled');
    const r = await ex.reply({ agent: agents.find((a) => a.id === 'arch'), message: 'مرحبا', task: null, history: [] });
    assert.match(r, /⚠/); assert.match(r, /لا مزوّد/);
  });
  const failing = fakeFetch({ onAgent: () => err(500, { error: 'x', code: 'timeout' }) });
  const ex2 = new RoutingExecutor({ fetchImpl: failing }); await ex2.init();
  const r2 = await ex2.reply({ agent: agents.find((a) => a.id === 'struct'), message: 'مرحبا', task: null, history: [] });
  assert.match(r2, /لم يُستبدل برد محاكى/);
});
