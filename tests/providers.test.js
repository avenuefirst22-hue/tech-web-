// Claude / OpenAI providers (with fakes — no network, no real keys), the backend handler, and error handling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as anthropic from '../server/providers/anthropic.js';
import * as openai from '../server/providers/openai.js';
import { ProviderError, scrub, acceptFiles } from '../server/providers/common.js';
import { handle, health, errorResponse, providerName } from '../server/agentHandler.js';
import { agents } from '../src/config/agents.js';
import {
  FAKE_OPENAI_KEY, FAKE_CLAUDE_KEY, FAKE_CLAUDE_MODEL, claudeOk, sdkError, fakeClaude, openaiOk, httpError, reportJson, stepBody,
} from './fixtures.js';

const claudeEnv = { ANTHROPIC_API_KEY: FAKE_CLAUDE_KEY, ANTHROPIC_MODEL: FAKE_CLAUDE_MODEL };
const base = { env: claudeEnv, model: FAKE_CLAUDE_MODEL, system: 'نظام اختبار', user: 'مستخدم اختبار' };
const noSleep = () => { const slept = []; return { slept, sleep: async (ms) => { slept.push(ms); } }; };

// ── Claude ────────────────────────────────────────────────────
test('claude: success returns text and token usage; the request has no sampling params and no thinking budget', async () => {
  const f = fakeClaude([claudeOk('{"ok":true}')]);
  const r = await anthropic.call({ ...base, schema: { type: 'object' } }, { createClient: f.createClient });
  assert.equal(r.text, '{"ok":true}');
  assert.deepEqual(r.usage, { inputTokens: 10, outputTokens: 5 });
  assert.equal(r.provider, 'anthropic');
  const p = f.calls[0];
  assert.equal(p.model, FAKE_CLAUDE_MODEL);
  assert.equal(p.output_config.format.type, 'json_schema');
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking']) assert.equal(k in p, false, `${k} must not be sent`);
  assert.equal(JSON.stringify(p).includes(FAKE_CLAUDE_KEY), false, 'the API key never goes into the request body');
});

test('claude: PDF and image files become document/image blocks', async () => {
  const f = fakeClaude([claudeOk('{}')]);
  const files = [{ name: 'a.pdf', data: 'data:application/pdf;base64,QUJD' }, { name: 'b.png', data: 'data:image/png;base64,QUJD' }, { name: 'c.exe', data: 'data:application/x-msdownload;base64,QUJD' }];
  await anthropic.call({ ...base, files }, { createClient: f.createClient });
  const content = f.calls[0].messages[0].content;
  assert.deepEqual(content.map((b) => b.type), ['document', 'image', 'text'], 'unsupported types are dropped');
});

test('claude: a recoverable error (429) is retried with backoff and then succeeds', async () => {
  const f = fakeClaude([sdkError(429, 'rate limited'), sdkError(529, 'overloaded'), claudeOk('{}')]);
  const { slept, sleep } = noSleep();
  const r = await anthropic.call(base, { createClient: f.createClient, sleep });
  assert.equal(r.attempts, 3);
  assert.equal(f.calls.length, 3);
  assert.equal(slept.length, 2);
  assert.ok(slept[1] > slept[0], 'exponential backoff');
});

test('claude: retry-after is honoured', async () => {
  const f = fakeClaude([sdkError(429, 'slow', { 'retry-after': '2' }), claudeOk('{}')]);
  const { slept, sleep } = noSleep();
  await anthropic.call(base, { createClient: f.createClient, sleep });
  assert.deepEqual(slept, [2000]);
});

test('claude: gives up after the retry budget and reports a recoverable error', async () => {
  const f = fakeClaude([sdkError(503, 'down')]);
  const { sleep } = noSleep();
  await assert.rejects(anthropic.call({ ...base, env: { ...claudeEnv, ANTHROPIC_MAX_RETRIES: '1' } }, { createClient: f.createClient, sleep }),
    (e) => e instanceof ProviderError && e.code === 'server' && e.recoverable === true);
  assert.equal(f.calls.length, 2);
});

test('claude: non-recoverable errors are NOT retried (400, 401)', async () => {
  for (const [status, code] of [[400, 'bad-request'], [401, 'auth']]) {
    const f = fakeClaude([sdkError(status, 'nope')]);
    await assert.rejects(anthropic.call(base, { createClient: f.createClient, sleep: noSleep().sleep }), (e) => e.code === code && e.recoverable === false);
    assert.equal(f.calls.length, 1);
  }
});

test('claude: a call that never answers times out (and is retried within budget)', async () => {
  const f = fakeClaude([() => new Promise(() => {})]);
  const env = { ...claudeEnv, ANTHROPIC_TIMEOUT_MS: '25', ANTHROPIC_MAX_RETRIES: '1' };
  await assert.rejects(anthropic.call({ ...base, env }, { createClient: f.createClient, sleep: noSleep().sleep }), (e) => e.code === 'timeout' && e.recoverable);
  assert.equal(f.calls.length, 2);
});

test('claude: connection failures are recoverable network errors', async () => {
  const f = fakeClaude([new Error('socket hang up'), claudeOk('{}')]);
  const r = await anthropic.call(base, { createClient: f.createClient, sleep: noSleep().sleep });
  assert.equal(r.attempts, 2);
});

test('claude: refusal and truncation are surfaced, not parsed as results', async () => {
  await assert.rejects(anthropic.call(base, { createClient: fakeClaude([claudeOk('', { stop_reason: 'refusal' })]).createClient }), (e) => e.code === 'refusal' && !e.recoverable);
  await assert.rejects(anthropic.call({ ...base, schema: {} }, { createClient: fakeClaude([claudeOk('{"a"', { stop_reason: 'max_tokens' })]).createClient }), (e) => e.code === 'truncated');
});

test('claude: missing key or model is a configuration error (no model is hard-coded)', async () => {
  await assert.rejects(anthropic.call({ ...base, env: {} }), (e) => e.code === 'config');
  await assert.rejects(anthropic.call({ ...base, model: '' }), (e) => e.code === 'config' && /ANTHROPIC_MODEL/.test(e.message));
  assert.equal(anthropic.configured({ ANTHROPIC_API_KEY: 'x' }), false, 'a key without a model is not "configured"');
  assert.equal(anthropic.configured(claudeEnv), true);
});

test('errors never leak API keys', async () => {
  const f = fakeClaude([sdkError(400, `bad request for key ${FAKE_CLAUDE_KEY} and Bearer abc.def`)]);
  await assert.rejects(anthropic.call(base, { createClient: f.createClient }), (e) => !e.message.includes(FAKE_CLAUDE_KEY) && !/Bearer abc/.test(e.message));
  assert.equal(scrub(`x ${FAKE_OPENAI_KEY} y`).includes('FAKE'), false);
});

// ── OpenAI ────────────────────────────────────────────────────
const openaiEnv = { OPENAI_API_KEY: FAKE_OPENAI_KEY };
test('openai: success, usage, and recoverable retry (429 then ok)', async () => {
  const seq = [httpError(429, 'slow down', '1'), openaiOk('{"a":1}')];
  const { slept, sleep } = noSleep();
  const r = await openai.call({ env: openaiEnv, model: 'm', system: 's', user: 'u' }, { fetchImpl: async () => seq.shift(), sleep });
  assert.equal(r.text, '{"a":1}');
  assert.deepEqual(r.usage, { inputTokens: 11, outputTokens: 7 });
  assert.deepEqual(slept, [1000]);
  assert.equal(r.attempts, 2);
});

test('openai: 400 is not retried; 401 is an auth error; keys are scrubbed', async () => {
  let n = 0;
  await assert.rejects(openai.call({ env: openaiEnv, model: 'm', system: 's', user: 'u' }, { fetchImpl: async () => { n++; return httpError(400, `bad ${FAKE_OPENAI_KEY}`); } }),
    (e) => e.code === 'bad-request' && !e.message.includes(FAKE_OPENAI_KEY));
  assert.equal(n, 1);
  await assert.rejects(openai.call({ env: openaiEnv, model: 'm', system: 's', user: 'u' }, { fetchImpl: async () => httpError(401, 'invalid') }), (e) => e.code === 'auth');
});

test('openai: timeout via abort is recoverable', async () => {
  const fetchImpl = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  await assert.rejects(openai.call({ env: { ...openaiEnv, OPENAI_TIMEOUT_MS: '20', OPENAI_MAX_RETRIES: '0' }, model: 'm', system: 's', user: 'u' }, { fetchImpl }), (e) => e.code === 'timeout' && e.recoverable);
});

test('files: only images and PDFs are accepted', () => {
  const ok = acceptFiles([{ name: 'a.pdf', data: 'data:application/pdf;base64,QQ==' }, { name: 'x', data: 'data:text/html;base64,QQ==' }, { name: 'i.jpg', data: 'data:image/jpg;base64,QQ==' }, { name: 'y', data: 'not-a-data-url' }], { max: 4 });
  assert.deepEqual(ok.map((f) => f.kind), ['pdf', 'image']);
  assert.equal(ok[1].mime, 'image/jpeg');
  assert.equal(acceptFiles([1, 2, 3, 4, 5].map((i) => ({ name: `f${i}.pdf`, data: 'data:application/pdf;base64,QQ==' }))).length, 3, 'at most 3 files by default');
});

// ── handler ───────────────────────────────────────────────────
test('handler: provider selection — OpenAI by default, Claude only when opted in', () => {
  const arch = agents.find((a) => a.id === 'arch');
  assert.equal(providerName(arch, {}), 'openai');
  assert.equal(providerName(arch, { AGENT_PROVIDER_OVERRIDE: 'anthropic' }), 'anthropic');
  assert.equal(providerName(arch, {}, 'anthropic'), 'anthropic');
  assert.equal(providerName({ ...arch, provider: 'anthropic' }, {}), 'anthropic');
  assert.equal(providerName(arch, { AGENT_PROVIDER_OVERRIDE: 'weird' }), 'openai');
});

test('handler: health only reports live agents when a provider is fully configured and the caller is allowed', () => {
  assert.equal(health({}).live, false);
  assert.deepEqual(health({}).providers, []);
  const h = health({ OPENAI_API_KEY: FAKE_OPENAI_KEY });
  assert.equal(h.live, true);
  assert.equal(h.agents.chief, 'openai');
  assert.equal(h.anthropic, false);
  assert.equal(health({ OPENAI_API_KEY: FAKE_OPENAI_KEY }, { ok: false }).live, false, 'not authorised → looks simulated');
  assert.equal(health({ ANTHROPIC_API_KEY: FAKE_CLAUDE_KEY }).live, false, 'agents default to OpenAI; a Claude key alone activates nothing');
  const c = health({ ...claudeEnv, AGENT_PROVIDER_OVERRIDE: 'anthropic' });
  assert.deepEqual(c.providers, ['anthropic']);
  assert.deepEqual(h.configProblems, []);
});

test('handler: a stage runs on OpenAI with the agent\'s own instructions and returns a validated, evidence-checked report', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = JSON.parse(init.body); return openaiOk(reportJson()); };
  const r = await handle(stepBody(), openaiEnv, { openai: { fetchImpl } });
  assert.equal(r.provider, 'openai');
  assert.deepEqual(r.usage, { inputTokens: 11, outputTokens: 7 });
  assert.equal(r.capability, 'review-architectural-drawings');
  assert.equal(r.report.findings[0].supported, true);
  assert.equal(r.report.findings[1].supported, false);
  assert.deepEqual(r.requests.map((q) => q.to), ['struct']);
  assert.ok(r.output.includes('روجعت بمحتواها'));
  assert.equal(sent.model, 'gpt-4.1', 'architectural is a strong-tier agent');
  const system = sent.messages[0].content;
  assert.ok(system.includes('المهندس المعماري'), 'the agent\'s own instruction file is in the system prompt');
  assert.ok(system.includes('قواعد'), 'shared rules are prepended');
  assert.ok(sent.messages[1].content.includes('D1 «ملف-اختبار-خيالي.pdf»'), 'document manifest is in the prompt');
  assert.equal(sent.response_format.json_schema.strict, true);
});

test('handler: without extracted content the report is honest about it (low confidence, unsupported)', async () => {
  const fetchImpl = async () => openaiOk(reportJson());
  const r = await handle(stepBody({ excerpts: [] }), openaiEnv, { openai: { fetchImpl } });
  assert.equal(r.report.confidence.level, 'low');
  assert.ok(r.report.findings.every((f) => !f.supported));
  assert.ok(r.output.includes('بيانات وصفية فقط'));
});

test('handler: Claude runs the same stage when opted in, with usage tracked', async () => {
  const f = fakeClaude([claudeOk(reportJson())]);
  const r = await handle(stepBody(), { ...claudeEnv, AGENT_PROVIDER_OVERRIDE: 'anthropic' }, { anthropic: { createClient: f.createClient } });
  assert.equal(r.provider, 'anthropic');
  assert.deepEqual(r.usage, { inputTokens: 10, outputTokens: 5 });
  assert.equal(f.calls[0].model, FAKE_CLAUDE_MODEL);
  assert.ok(f.calls[0].system.includes('المهندس المعماري'));
  assert.equal(r.report.documentsReviewed[0].contentAvailable, true);
});

test('handler: Claude requested for an agent without configuration is a config error, not a silent switch', async () => {
  await assert.rejects(handle(stepBody({ provider: 'anthropic' }), openaiEnv, {}), (e) => e.code === 'config');
});

test('handler: permission restrictions are enforced on the server too', async () => {
  const fetchImpl = async () => openaiOk(reportJson());
  // arch is not allowed the compliance gate
  await assert.rejects(handle(stepBody({ stageId: 'compliance' }), openaiEnv, { openai: { fetchImpl } }), (e) => e.code === 'forbidden');
  // qs does not take part in a drawing review…
  await assert.rejects(handle(stepBody({ agentId: 'qs' }), openaiEnv, { openai: { fetchImpl } }), (e) => e.code === 'forbidden' && /ليس مشاركاً/.test(e.message));
  // …unless the Chief's plan pulled it in because the request named it
  const ok = await handle(stepBody({ agentId: 'qs', plan: { disciplines: [{ agentId: 'qs', role: 'consulted' }] } }), openaiEnv, { openai: { fetchImpl } });
  assert.equal(ok.capability, 'advisory-input');
});

test('handler: invalid JSON from the model is a non-recoverable error, not a made-up report', async () => {
  const fetchImpl = async () => openaiOk('هذا ليس JSON');
  await assert.rejects(handle(stepBody(), openaiEnv, { openai: { fetchImpl } }), (e) => e.code === 'invalid-json' && e.recoverable === false);
});

test('handler: agent-to-agent answers and chat', async () => {
  const answer = JSON.stringify({ answer: 'جواب اختباري', resolved: true, followUpQuestion: '', speech: 'تم' });
  const r = await handle({ op: 'collab', agentId: 'struct', from: 'arch', kind: 'info', question: 'سؤال اختباري؟', reason: 'سبب', documents: [] }, openaiEnv, { openai: { fetchImpl: async () => openaiOk(answer) } });
  assert.equal(r.resolved, true);
  assert.equal(r.answer, 'جواب اختباري');
  await assert.rejects(handle({ op: 'collab', agentId: 'arch', from: 'arch', kind: 'info', question: 'x' }, openaiEnv, {}), (e) => e.code === 'bad-request');
  const c = await handle({ op: 'chat', agentId: 'cost', message: 'مرحباً', history: [] }, openaiEnv, { openai: { fetchImpl: async () => openaiOk('أهلاً') } });
  assert.equal(c.reply, 'أهلاً');
  await assert.rejects(handle({ op: 'nope' }, openaiEnv, {}), (e) => e.code === 'bad-request');
});

test('handler: HTTP error mapping keeps the recoverable flag and hides secrets', () => {
  const rl = errorResponse(new ProviderError('rate-limit', `slow ${FAKE_CLAUDE_KEY}`, { recoverable: true }));
  assert.equal(rl.status, 503);
  assert.equal(rl.body.recoverable, true);
  assert.equal(rl.body.code, 'rate-limit');
  assert.ok(!JSON.stringify(rl.body).includes(FAKE_CLAUDE_KEY));
  assert.equal(errorResponse(new ProviderError('forbidden', 'x')).status, 403);
  assert.equal(errorResponse(new ProviderError('config', 'x')).status, 503);
  assert.equal(errorResponse(new Error('boom')).status, 500);
});
