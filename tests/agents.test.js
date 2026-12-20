// Agent configuration, instruction files and permission rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agents } from '../src/config/agents.js';
import { rooms } from '../src/config/rooms.js';
import { services } from '../src/config/services.js';
import { stages } from '../src/config/workflow.js';
import { capabilities, FORBIDDEN_FOR_AGENTS } from '../src/agents/capabilities.js';
import { tools } from '../src/agents/tools.js';
import { canPerform, capabilityFor } from '../src/agents/permissions.js';
import { knowledgeBases } from '../src/config/knowledge.js';
import { instructionProblem, validateInstructions, loadAgent, clearInstructionCache } from '../server/agentLoader.js';

const ids = agents.map((a) => a.id);
const kbIds = new Set(knowledgeBases.map((k) => k.id));
const roomIds = new Set(rooms.map((r) => r.id));
const STRING_FIELDS = ['id', 'folder', 'name', 'short', 'title', 'discipline', 'role', 'room', 'color', 'provider', 'tier'];
const LIST_FIELDS = ['responsibilities', 'allowedTasks', 'restrictedTasks', 'requiredInputs', 'expectedOutputs', 'knowledgeSources', 'availableTools', 'reviewChecklist', 'escalationRules'];

test('the roster is the approved 13 agents with exactly one orchestrator', () => {
  assert.equal(agents.length, 13);
  assert.equal(new Set(ids).size, 13, 'ids must be unique');
  assert.deepEqual(ids, ['chief', 'doccontrol', 'governance', 'arch', 'struct', 'mep', 'bim', 'qs', 'cost', 'planning', 'contracts', 'procurement', 'qaqc']);
  assert.deepEqual(agents.filter((a) => a.role === 'orchestrator').map((a) => a.id), ['chief']);
});

for (const a of agents) {
  test(`agent config is complete and consistent: ${a.id}`, () => {
    for (const f of STRING_FIELDS) assert.ok(typeof a[f] === 'string' && a[f].trim(), `${a.id}.${f} missing`);
    for (const f of LIST_FIELDS) assert.ok(Array.isArray(a[f]) && a[f].length > 0, `${a.id}.${f} must be a non-empty list`);
    assert.ok(roomIds.has(a.room), `${a.id}: unknown room ${a.room}`);
    assert.ok(['strong', 'fast'].includes(a.tier));
    assert.equal(a.provider, 'openai', 'Claude is opt-in, never the default');
    assert.ok(a.reviewChecklist.length >= 3);
    a.knowledgeSources.forEach((k) => assert.ok(kbIds.has(k), `${a.id}: unknown knowledge base ${k}`));
    a.availableTools.forEach((t) => assert.ok(tools[t], `${a.id}: unknown tool ${t}`));
    a.allowedTasks.forEach((c) => assert.ok(capabilities[c], `${a.id}: unknown capability ${c}`));
    a.restrictedTasks.forEach((c) => assert.ok(capabilities[c], `${a.id}: unknown restricted capability ${c}`));
    a.escalationRules.forEach((r) => {
      assert.ok(r.when && r.to && r.action, `${a.id}: escalation rule incomplete`);
      assert.ok(r.to === 'supervisor' || ids.includes(r.to), `${a.id}: escalation target ${r.to}`);
    });
  });

  test(`no agent may approve, certify or sign: ${a.id}`, () => {
    for (const c of FORBIDDEN_FOR_AGENTS) {
      assert.ok(!a.allowedTasks.includes(c), `${a.id} must not be allowed ${c}`);
      assert.ok(a.restrictedTasks.includes(c), `${a.id} must list ${c} as restricted`);
      assert.equal(canPerform(a, c).ok, false);
    }
    assert.equal(a.allowedTasks.filter((c) => a.restrictedTasks.includes(c)).length, 0, 'allowed and restricted overlap');
  });

  test(`instruction file exists and is valid: ${a.id}`, () => {
    clearInstructionCache();
    assert.equal(instructionProblem(a), null);
    const loaded = loadAgent(a);
    assert.ok(loaded.instructions.length >= 200);
    assert.ok(loaded.rules.includes('JSON') || loaded.rules.length > 200, 'shared rules are loaded');
  });
}

test('MEP is documented as combined mechanical + electrical and prepared to split', () => {
  const mep = agents.find((a) => a.id === 'mep');
  assert.equal(mep.futureSplit.length, 2);
  assert.deepEqual(mep.futureSplit.map((x) => x.id), ['mechanical', 'electrical']);
  assert.ok(mep.notes.includes('ميكانيكا'));
  assert.ok(kbIds.has('kb.mep'));
});

test('missing, empty, placeholder and too-short instruction files are all rejected', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-test-'));
  try {
    const mk = (name, text) => { fs.mkdirSync(path.join(dir, name)); if (text !== null) fs.writeFileSync(path.join(dir, name, 'instructions.md'), text); };
    mk('empty', '   \n'); mk('todo', 'TODO write instructions'); mk('short', 'قصير'); mk('good', 'تعليمات اختبار خيالية. '.repeat(20)); mk('nofile', null);
    fs.mkdirSync(path.join(dir, '_shared')); fs.writeFileSync(path.join(dir, '_shared', 'rules.md'), 'قواعد مشتركة اختبارية');
    const p = (folder) => instructionProblem({ id: folder, folder }, { dir });
    assert.equal(p('nofile').code, 'missing');
    assert.equal(p('absent').code, 'missing');
    assert.equal(p('empty').code, 'empty');
    assert.equal(p('todo').code, 'todo');
    assert.equal(p('short').code, 'too-short');
    assert.equal(p('good'), null);
    const all = validateInstructions([{ id: 'good', folder: 'good' }, { id: 'empty', folder: 'empty' }], { dir });
    assert.deepEqual(all.map((x) => x.agentId), ['empty']);
    assert.throws(() => loadAgent({ id: 'todo', folder: 'todo' }, { dir }), (e) => e.code === 'config');
    // a missing shared-rules file is also a configuration error
    fs.rmSync(path.join(dir, '_shared', 'rules.md'));
    assert.ok(validateInstructions([], { dir }).some((x) => x.agentId === '_shared'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); clearInstructionCache(); }
});

test('canPerform: allowed vs restricted vs unknown capability', () => {
  const struct = agents.find((a) => a.id === 'struct');
  assert.equal(canPerform(struct, 'review-structural-documents').ok, true);
  assert.equal(canPerform(struct, 'review-architectural-drawings').ok, false, 'not in allowedTasks');
  assert.equal(canPerform(struct, 'no-such-capability').ok, false);
  assert.equal(canPerform(undefined, 'advisory-input').ok, false);
  assert.equal(canPerform({ ...struct, allowedTasks: ['review-boq'], restrictedTasks: ['review-boq'] }, 'review-boq').ok, false, 'restriction wins over allowance');
});

test('every stage declares a capability and every assigned agent may perform it', () => {
  stages.filter((s) => !s.actor.human).forEach((s) => assert.ok(s.needs, `stage ${s.id} has no "needs"`));
  for (const svc of services) {
    for (const [agentId, cap] of Object.entries(svc.assignments)) {
      assert.equal(canPerform(agents.find((a) => a.id === agentId), cap).ok, true, `${svc.id}: ${agentId} → ${cap}`);
    }
    const involved = new Set([svc.primary, ...svc.supporting]);
    involved.forEach((id) => assert.ok(svc.assignments[id], `${svc.id}: ${id} has no assignment`));
    const unassigned = agents.find((a) => !svc.assignments[a.id] && a.id !== 'chief');
    assert.equal(capabilityFor({ needs: '$assignment' }, svc, unassigned.id), 'advisory-input', 'unassigned agents default to advisory');
  }
});
