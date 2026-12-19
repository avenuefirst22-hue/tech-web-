// ─────────────────────────────────────────────────────────────
// Server-side gate for the agent endpoint. A call is allowed only if:
//   1. it carries a valid Supabase session token (checked with Supabase), and
//   2. the user's email is confirmed and listed in SUPERVISOR_EMAILS.
// Sign-ups on the Supabase project therefore cannot spend your OpenAI credit.
//
// LOGIN IS OPTIONAL. With no Supabase env vars there is no login and the gate
// is open: access is then controlled only by Vercel Deployment Protection
// (keep it ON) plus the per-instance rate limit below. To turn login on, set
// VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and SUPERVISOR_EMAILS.
// ─────────────────────────────────────────────────────────────

export async function authorize(headers, env) {
  const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return { ok: true, user: null }; // login not enabled
  }

  const raw = headers?.authorization || headers?.Authorization || '';
  const token = raw.startsWith('Bearer ') ? raw.slice(7).trim() : '';
  if (!token) return { ok: false, status: 401, error: 'login required' };

  let res;
  try {
    res = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, status: 503, error: 'auth service unreachable' };
  }
  if (!res.ok) return { ok: false, status: 401, error: 'invalid or expired session' };

  const user = await res.json();
  const email = String(user.email || '').toLowerCase();
  if (!user.email_confirmed_at && !user.confirmed_at) return { ok: false, status: 403, error: 'email not confirmed' };

  const allow = String(env.SUPERVISOR_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!allow.length || !allow.includes(email)) return { ok: false, status: 403, error: 'not an approved supervisor' };

  return { ok: true, user: { id: user.id, email } };
}

// Simple per-instance cap on model calls (default 120 per 10 minutes) so a
// stuck loop or an exposed URL cannot drain the OpenAI balance quickly.
// Serverless instances each keep their own counter, so this is a brake, not a quota.
const hits = [];
export function allowCall(env, now = Date.now()) {
  const limit = Number(env.AGENT_CALLS_PER_10MIN) || 120;
  while (hits.length && now - hits[0] > 600000) hits.shift();
  if (hits.length >= limit) return false;
  hits.push(now);
  return true;
}
