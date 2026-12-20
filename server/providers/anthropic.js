// ─────────────────────────────────────────────────────────────
// Anthropic (Claude) provider — official @anthropic-ai/sdk, server-side only.
//
//   ANTHROPIC_API_KEY      required (never sent to the browser)
//   ANTHROPIC_MODEL        required — NOT hard-coded here on purpose, so you pick
//                          (and can change) the model without touching code
//   ANTHROPIC_TIMEOUT_MS   per attempt, default 90000
//   ANTHROPIC_MAX_RETRIES  recoverable errors only, default 2
//   ANTHROPIC_MAX_TOKENS   default 6000
//   ANTHROPIC_EFFORT       optional: low | medium | high | xhigh | max
//
// Notes for current Claude models: no temperature/top_p/top_k and no
// budget_tokens are sent (newer models reject them); structured output uses
// output_config.format; refusals and truncation are checked via stop_reason.
// The SDK's own retry is turned OFF (maxRetries: 0): we retry ourselves so
// the policy is explicit, testable, and shows up in the usage record.
// ─────────────────────────────────────────────────────────────
import { ProviderError, errorFromStatus, retry, withTimeout, scrub, clip, acceptFiles } from './common.js';

export const configured = (env) => !!env.ANTHROPIC_API_KEY && !!env.ANTHROPIC_MODEL;
export const modelFor = (agent, env) => agent.model || env.ANTHROPIC_MODEL || '';

/** Real client, created lazily so the SDK is only loaded when Claude is actually used. */
async function defaultCreateClient(env, timeoutMs) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: timeoutMs });
}

/** Turn whatever the SDK (or a fake) threw into a ProviderError. */
function classify(e) {
  if (e instanceof ProviderError) return e;
  const status = typeof e?.status === 'number' ? e.status : null;
  const h = e?.headers;
  const ra = Number(typeof h?.get === 'function' ? h.get('retry-after') : h?.['retry-after']);
  const retryAfterMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : null;
  if (status) return errorFromStatus(status, e.message, retryAfterMs);
  const name = String(e?.name || e?.constructor?.name || '');
  if (/timeout/i.test(name)) return new ProviderError('timeout', 'انتهت مهلة الاتصال بـ Claude', { recoverable: true });
  return new ProviderError('network', `تعذر الاتصال بـ Claude: ${clip(scrub(e?.message), 160)}`, { recoverable: true });
}

function buildContent(user, files) {
  const accepted = acceptFiles(files);
  if (!accepted.length) return user;
  return [
    ...accepted.map((f) => (f.kind === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data } }
      : { type: 'image', source: { type: 'base64', media_type: f.mime, data: f.data } })),
    { type: 'text', text: user },
  ];
}

/**
 * @param {object} p { env, model, system, user, files?, schema?, maxTokens?, history? }
 * @param {object} deps { createClient?, sleep? } — injectable for tests
 * @returns {{ text, usage:{inputTokens,outputTokens}, model, provider:'anthropic', attempts, stopReason }}
 */
export async function call({ env, model, system, user, files, schema, maxTokens, history = [] }, deps = {}) {
  if (!env.ANTHROPIC_API_KEY) throw new ProviderError('config', 'ANTHROPIC_API_KEY is not set');
  if (!model) throw new ProviderError('config', 'ANTHROPIC_MODEL is not set');
  const timeoutMs = Number(env.ANTHROPIC_TIMEOUT_MS) || 90000;
  const retries = env.ANTHROPIC_MAX_RETRIES !== undefined && env.ANTHROPIC_MAX_RETRIES !== '' ? Number(env.ANTHROPIC_MAX_RETRIES) : 2;
  const client = await (deps.createClient || defaultCreateClient)(env, timeoutMs);

  const params = {
    model,
    max_tokens: maxTokens || Number(env.ANTHROPIC_MAX_TOKENS) || 6000,
    system,
    messages: [...history, { role: 'user', content: buildContent(user, files) }],
  };
  const output_config = {};
  if (schema) output_config.format = { type: 'json_schema', schema };
  if (env.ANTHROPIC_EFFORT) output_config.effort = env.ANTHROPIC_EFFORT;
  if (Object.keys(output_config).length) params.output_config = output_config;

  let attempts = 0;
  const msg = await retry(async () => {
    attempts++;
    try { return await withTimeout(client.messages.create(params), timeoutMs, 'Claude'); } catch (e) { throw classify(e); }
  }, { retries, sleep: deps.sleep });

  if (msg.stop_reason === 'refusal') throw new ProviderError('refusal', 'رفض Claude تنفيذ الطلب (stop_reason: refusal)');
  const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (msg.stop_reason === 'max_tokens' && schema) throw new ProviderError('truncated', 'انقطع رد Claude قبل اكتماله (max_tokens)');
  return {
    text, model: msg.model || model, provider: 'anthropic', attempts, stopReason: msg.stop_reason || null,
    usage: { inputTokens: msg.usage?.input_tokens || 0, outputTokens: msg.usage?.output_tokens || 0 },
  };
}
