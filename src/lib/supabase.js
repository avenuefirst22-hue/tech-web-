// Supabase browser client. Only the public URL and publishable key are used
// here (safe to ship to the browser; real access is controlled by RLS and by
// the server-side allowlist in server/auth.js).
// If the env vars are missing (plain local dev) `supabase` is null and the
// login screen is skipped.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = url && key ? createClient(url, key) : null;

/** Authorization header for calls to our own /api endpoints. */
export async function authHeaders() {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function signOut() {
  await supabase?.auth.signOut();
  window.location.reload(); // drop all in-memory simulated state
}
