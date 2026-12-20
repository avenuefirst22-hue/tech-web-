// Free pre-flight check before switching live agents on. Costs nothing: it never generates text.
//   npm run check:live
// Checks: (1) every agent's instruction file is valid, (2) which providers are configured,
// (3) that each configured key is accepted (a model lookup, not a completion).
// Prints only yes/no and HTTP statuses — never a key, never a prompt.
import { readFileSync, existsSync } from 'node:fs';
import { agents } from '../src/config/agents.js';
import { validateInstructions } from '../server/agentLoader.js';
import { health } from '../server/agentHandler.js';

// minimal .env loader (does not override variables already set)
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const env = process.env;
const yes = (b) => (b ? '✔' : '✘');
let failed = false;

const problems = validateInstructions(agents);
console.log(`${yes(!problems.length)} instruction files: ${agents.length - problems.length}/${agents.length} valid`);
problems.forEach((p) => console.log(`    - ${p.agentId}: ${p.message}`));
if (problems.length) failed = true;

const h = health(env);
console.log(`${yes(h.openai)} OpenAI configured (OPENAI_API_KEY)`);
console.log(`${yes(h.anthropic)} Claude configured (ANTHROPIC_API_KEY + ANTHROPIC_MODEL)`);
console.log(`  providers that would be LIVE for agents: ${h.providers.join(', ') || 'none → app stays simulated'}`);
const perProvider = {};
Object.values(h.agents).forEach((p) => { if (p) perProvider[p] = (perProvider[p] || 0) + 1; });
Object.entries(perProvider).forEach(([p, n]) => console.log(`    ${p}: ${n} agents`));

if (env.OPENAI_API_KEY) {
  try {
    const r = await fetch(`${env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/models`, { headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, signal: AbortSignal.timeout(15000) });
    console.log(`${yes(r.ok)} OpenAI key accepted (HTTP ${r.status})`);
    if (!r.ok) failed = true;
  } catch (e) { console.log(`✘ OpenAI unreachable (${e.name})`); failed = true; }
}
if (env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL) {
  try {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    const m = await new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 15000 }).models.retrieve(env.ANTHROPIC_MODEL);
    console.log(`✔ Claude key accepted and model "${m.id}" exists`);
  } catch (e) { console.log(`✘ Claude check failed (HTTP ${e.status ?? 'n/a'}): key rejected or model id unknown`); failed = true; }
} else if (env.ANTHROPIC_API_KEY) {
  console.log('✘ ANTHROPIC_MODEL is empty — set the model id you want (it is not hard-coded)'); failed = true;
}
console.log(failed ? '\nNOT READY — fix the ✘ items above.' : '\nReady. (This check never makes a billable generation call.)');
process.exit(failed ? 1 : 0);
