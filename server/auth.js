// ─────────────────────────────────────────────────────────────
// Server-side gate for the agent endpoint. A call is allowed only if:
//   1. it carries a valid Supabase session token (checked with Supabase), and
//   2. the user's email is confirmed and listed in SUPERVISOR_EMAILS.
// Sign-ups on the Supabase project therefore cannot spend your OpenAI credit.
//
// Fail-closed on Vercel: if Supabase is not configured there, every call is
// refused. Locally (no Supabase env) the gate is open so `npm run dev` works.
// ─────────────────────────────────────────────────────────────

export async function authorize(headers, env) {
  const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return env.VERCEL
      ? { ok: false, status: 503, error: 'auth is not configured' }
      : { ok: true, user: null };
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
