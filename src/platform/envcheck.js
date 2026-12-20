// Startup validation of environment variables (Phase 5). Reports NAMES only — never values.
const has = (env, k) => typeof env[k] === 'string' && env[k].trim() !== '';

export function validateEnv(env = {}, { mode = 'development' } = {}) {
  const missing = []; const warnings = []; const info = [];
  const anyProvider = has(env, 'OPENAI_API_KEY') || has(env, 'ANTHROPIC_API_KEY');
  if (!anyProvider) (mode === 'production' ? missing : warnings).push(mode === 'production' ? 'OPENAI_API_KEY أو ANTHROPIC_API_KEY' : 'لا مفتاح مزوّد: الوضع المحاكى فقط');
  if (has(env, 'ANTHROPIC_API_KEY') && !has(env, 'ANTHROPIC_MODEL')) missing.push('ANTHROPIC_MODEL');
  if (has(env, 'OPENAI_API_KEY') && !has(env, 'OPENAI_MODEL_STRONG')) warnings.push('OPENAI_MODEL_STRONG غير مضبوط (سيُستخدم الافتراضي)');
  if (mode === 'production') {
    for (const k of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']) if (!has(env, k)) missing.push(k);
    if (has(env, 'VITE_SUPABASE_URL') && !has(env, 'SUPERVISOR_EMAILS')) missing.push('SUPERVISOR_EMAILS (مطلوب عند تفعيل الدخول)');
  }
  // a secret must never be exposed to the browser bundle: VITE_* variables are public by design
  for (const k of Object.keys(env)) if (/^VITE_/.test(k) && /(SECRET|SERVICE_ROLE|PRIVATE|OPENAI|ANTHROPIC|TOKEN)/i.test(k)) missing.push(`${k}: متغير VITE_ يُنشر للمتصفح — لا تضع به أسراراً`);
  info.push(`provider-keys:${anyProvider ? 'present' : 'absent'}`);
  return { ok: missing.length === 0, mode, missing, warnings, info };
}
