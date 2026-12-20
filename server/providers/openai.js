// ─────────────────────────────────────────────────────────────
// OpenAI provider (the default for every agent today). Server-side only.
//   OPENAI_API_KEY, OPENAI_MODEL_STRONG / OPENAI_MODEL_FAST (see agent.tier),
//   OPENAI_BASE_URL (optional), OPENAI_TIMEOUT_MS (default 60000),
//   OPENAI_MAX_RETRIES (default 2), OPENAI_MAX_TOKENS (default 2500).
// `fetchImpl` is injectable so tests never touch the network.
// ─────────────────────────────────────────────────────────────
import { ProviderError, errorFromStatus, retry, scrub, clip, acceptFiles } from './common.js';

export const configured = (env) => !!env.OPENAI_API_KEY;
export const modelFor = (agent, env) => agent.model
  || (agent.tier === 'strong' ? env.OPENAI_MODEL_STRONG || 'gpt-4.1' : env.OPENAI_MODEL_FAST || 'gpt-4.1-mini');

function buildContent(user, files) {
  const accepted = acceptFiles(files);
  if (!accepted.length) return user;
  return [
    { type: 'text', text: user },
    ...accepted.map((f) => (f.kind === 'pdf'
      ? { type: 'file', file: { filename: f.name, file_data: f.dataUrl } }
      : { type: 'image_url', image_url: { url: f.dataUrl } })),
  ];
}

export async function call({ env, model, system, user, files, schema, maxTokens, history = [], schemaName = 'result' }, deps = {}) {
  if (!env.OPENAI_API_KEY) throw new ProviderError('config', 'OPENAI_API_KEY is not set');
  const fetchImpl = deps.fetchImpl || fetch;
  const timeoutMs = Number(env.OPENAI_TIMEOUT_MS) || 60000;
  const retries = env.OPENAI_MAX_RETRIES !== undefined && env.OPENAI_MAX_RETRIES !== '' ? Number(env.OPENAI_MAX_RETRIES) : 2;
  const body = {
    model, temperature: 0.2, max_tokens: maxTokens || Number(env.OPENAI_MAX_TOKENS) || 2500,
    messages: [{ role: 'system', content: system }, ...history, { role: 'user', content: buildContent(user, files) }],
    ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } } } : {}),
  };

  let attempts = 0;
  const data = await retry(async () => {
    attempts++;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const ra = Number(res.headers?.get?.('retry-after'));
        throw errorFromStatus(res.status, await res.text(), Number.isFinite(ra) && ra > 0 ? ra * 1000 : null);
      }
      return await res.json();
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      if (e?.name === 'AbortError') throw new ProviderError('timeout', `انتهت مهلة OpenAI (${Math.round(timeoutMs / 1000)} ث)`, { recoverable: true });
      throw new ProviderError('network', `تعذر الاتصال بـ OpenAI: ${clip(scrub(e?.message), 160)}`, { recoverable: true });
    } finally { clearTimeout(timer); }
  }, { retries, sleep: deps.sleep });

  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'length' && schema) throw new ProviderError('truncated', 'انقطع رد النموذج قبل اكتماله (max_tokens)');
  if (choice?.message?.refusal) throw new ProviderError('refusal', 'رفض النموذج تنفيذ الطلب');
  return {
    text: choice?.message?.content || '', model: data.model || model, provider: 'openai', attempts, stopReason: choice?.finish_reason || null,
    usage: { inputTokens: data.usage?.prompt_tokens || 0, outputTokens: data.usage?.completion_tokens || 0 },
  };
}
