// ─────────────────────────────────────────────────────────────
// Loads each agent's instruction file (src/agents/<folder>/instructions.md)
// and the shared rules (src/agents/_shared/rules.md). Node only.
// The system prompt is only ever built from files that pass validation:
// a missing, empty, placeholder (TODO) or too-short file is a CONFIG ERROR,
// never silently replaced by a generic prompt.
// On Vercel the folder is shipped with the function via vercel.json
// ("includeFiles": "src/agents/**").
// ─────────────────────────────────────────────────────────────
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const AGENTS_DIR = fileURLToPath(new URL('../src/agents/', import.meta.url));
export const MIN_INSTRUCTION_CHARS = 200;

const cache = new Map();
const read = (file) => {
  if (!cache.has(file)) cache.set(file, readFileSync(file, 'utf8'));
  return cache.get(file);
};
export const clearInstructionCache = () => cache.clear();

/** Problem with an agent's instructions, or null when fine. */
export function instructionProblem(agent, { dir = AGENTS_DIR } = {}) {
  const file = path.join(dir, agent.folder || agent.id, agent.instructionsFile || 'instructions.md');
  if (!existsSync(file)) return { agentId: agent.id, code: 'missing', message: `ملف التعليمات غير موجود: ${path.relative(dir, file)}` };
  const text = read(file).trim();
  if (!text) return { agentId: agent.id, code: 'empty', message: 'ملف التعليمات فارغ' };
  if (/^\s*(TODO|todo)\b/.test(text) || /\bTODO\b/.test(text.slice(0, 120))) return { agentId: agent.id, code: 'todo', message: 'ملف التعليمات ما زال نصاً مؤقتاً (TODO)' };
  if (text.length < MIN_INSTRUCTION_CHARS) return { agentId: agent.id, code: 'too-short', message: `ملف التعليمات قصير جداً (${text.length} حرفاً)` };
  return null;
}

/** All problems across a roster (also checks the shared rules file). */
export function validateInstructions(agentList, opts = {}) {
  const dir = opts.dir || AGENTS_DIR;
  const problems = agentList.map((a) => instructionProblem(a, opts)).filter(Boolean);
  const rules = path.join(dir, '_shared', 'rules.md');
  if (!existsSync(rules) || !read(rules).trim()) problems.push({ agentId: '_shared', code: 'missing', message: 'ملف القواعد المشتركة غير موجود أو فارغ' });
  return problems;
}

/** { rules, instructions } for one agent, or throws an Error with code 'config'. */
export function loadAgent(agent, opts = {}) {
  const dir = opts.dir || AGENTS_DIR;
  const problem = instructionProblem(agent, opts);
  if (problem) { const e = new Error(`${agent.id}: ${problem.message}`); e.code = 'config'; throw e; }
  const rulesFile = path.join(dir, '_shared', 'rules.md');
  return {
    rules: existsSync(rulesFile) ? read(rulesFile).trim() : '',
    instructions: read(path.join(dir, agent.folder || agent.id, agent.instructionsFile || 'instructions.md')).trim(),
  };
}
