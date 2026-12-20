// ─────────────────────────────────────────────────────────────
// Shared plumbing for model providers: one error type, secret scrubbing,
// timeouts, retry with backoff, and safe handling of attached files.
// Pure Node, no network of its own — easy to test with fakes.
// ─────────────────────────────────────────────────────────────

/**
 * code: config | auth | rate-limit | timeout | network | server | bad-request |
 *       refusal | truncated | invalid-json | forbidden | unknown
 * recoverable: true when trying again later can plausibly succeed.
 */
export class ProviderError extends Error {
  constructor(code, message, { recoverable = false, status = null, retryAfterMs = null } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.recoverable = recoverable;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Remove anything that looks like an API key from text that may reach logs, the UI or the activity feed. */
export const scrub = (s) => String(s ?? '')
  .replace(/sk-ant-[A-Za-z0-9_-]+/g, '[key]')
  .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[key]')
  .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [key]');

export const clip = (s, n) => { const t = String(s ?? ''); return t.length > n ? t.slice(0, n) + '…' : t; };

/** Map an HTTP status to a ProviderError (shared by both providers). */
export function errorFromStatus(status, message, retryAfterMs = null) {
  const msg = clip(scrub(message), 240);
  if (status === 401 || status === 403) return new ProviderError('auth', `رفض المزوّد المفتاح أو الصلاحية (${status}): ${msg}`, { status });
  if (status === 408) return new ProviderError('timeout', `انتهت مهلة الطلب (${status})`, { status, recoverable: true, retryAfterMs });
  if (status === 429) return new ProviderError('rate-limit', `تجاوز حد الطلبات (${status}): ${msg}`, { status, recoverable: true, retryAfterMs });
  if (status === 409 || status >= 500) return new ProviderError('server', `خطأ من المزوّد (${status}): ${msg}`, { status, recoverable: true, retryAfterMs });
  return new ProviderError('bad-request', `طلب غير مقبول (${status}): ${msg}`, { status });
}

/** Reject if `promise` takes longer than `ms`. */
export function withTimeout(promise, ms, label = 'request') {
  let timer;
  const t = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ProviderError('timeout', `انتهت مهلة ${label} (${Math.round(ms / 1000)} ث)`, { recoverable: true })), ms);
  });
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Run `fn(attempt)`; retry only ProviderErrors marked recoverable, with
 * exponential backoff (honouring retry-after). Anything else throws at once.
 */
export async function retry(fn, { retries = 2, baseMs = 800, maxMs = 8000, sleep = defaultSleep } = {}) {
  let last;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try { return await fn(attempt); } catch (e) {
      last = e;
      if (!(e instanceof ProviderError) || !e.recoverable || attempt === retries) throw e;
      await sleep(Math.min(e.retryAfterMs ?? baseMs * 2 ** attempt, maxMs));
    }
  }
  throw last;
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);

/**
 * Validate files the browser sent as data: URLs. Returns only what the server
 * will really hand to the model: [{ kind:'image'|'pdf', name, mime, data(base64), dataUrl }].
 */
export function acceptFiles(files, { max = 3, maxChars = 4.2e6 } = {}) {
  const out = [];
  let chars = 0;
  for (const f of (Array.isArray(files) ? files : []).slice(0, max)) {
    const dataUrl = typeof f?.data === 'string' ? f.data : '';
    const m = /^data:([\w/+.-]+);base64,/i.exec(dataUrl.slice(0, 120));
    if (!m || chars + dataUrl.length > maxChars) continue;
    const mime = m[1].toLowerCase();
    const kind = IMAGE_TYPES.has(mime) ? 'image' : mime === 'application/pdf' ? 'pdf' : null;
    if (!kind) continue;
    chars += dataUrl.length;
    out.push({ kind, name: clip(String(f.name || (kind === 'pdf' ? 'file.pdf' : 'image')), 80), mime: mime === 'image/jpg' ? 'image/jpeg' : mime, data: dataUrl.slice(m[0].length), dataUrl });
  }
  return out;
}
