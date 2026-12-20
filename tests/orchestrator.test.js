// Chief's planning, task routing, permission restrictions, and the collaboration broker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agents } from '../src/config/agents.js';
import { serviceById } from '../src/engine/resolve.js';
import { planTask, effectiveService, checkPermissions, evidenceLevel } from '../src/engine/orchestrator.js';
import { CollaborationBroker } from '../src/engine/collaboration.js';
import { mentionedAgents } from '../src/engine/addressing.js';

const drawing = serviceById['drawing-review'];
const submittal = serviceById['material-submittal'];
const req = (over = {}) => ({ description: '[اختبار خيالي]', documents: [], attachments: [], ...over });

test('routing: the plan follows the service (primary + supporting) with a capability per agent', () => {
  const plan = planTask({ request: req(), service: drawing });
  assert.deepEqual(plan.disciplines.map((d) => [d.agentId, d.role]), [['arch', 'primary'], ['struct', 'supporting'], ['mep', 'supporting'], ['bim', 'supporting']]);
  assert.equal(plan.disciplines.find((d) => d.agentId === 'mep').capability, 'review-mep-documents');
  const m = planTask({ request: req(), service: submittal });
  assert.equal(m.disciplines[0].agentId, 'struct');
  assert.equal(m.disciplines.find((d) => d.agentId === 'qaqc').capability, 'prepare-inspection-checklists');
  assert.deepEqual(plan.violations, []);
  assert.deepEqual(m.violations, []);
});

test('routing: disciplines named in the request are consulted, capped at two, never duplicated', () => {
  const one = planTask({ request: req({ description: 'يلزم رأي مهندس الكميات' }), service: drawing });
  assert.deepEqual(one.extras.map((e) => e.agentId), ['qs']);
  assert.equal(one.disciplines.find((d) => d.agentId === 'qs').role, 'consulted');
  const many = planTask({ request: req({ description: 'الكميات والتكاليف والعقود والمشتريات' }), service: drawing });
  assert.equal(many.extras.length, 2, 'capped by maxExtraConsultants');
  const dup = planTask({ request: req({ description: 'المعماري والإنشائي' }), service: drawing });
  assert.deepEqual(dup.extras, [], 'agents already in the service are not added again');
  const eff = effectiveService(drawing, one);
  assert.ok(eff.supporting.includes('qs'));
  assert.equal(eff.assignments.qs, 'advisory-input');
  assert.ok(!drawing.supporting.includes('qs'), 'the shared service config is not mutated');
  assert.deepEqual(mentionedAgents('مهندس الكميات'), ['qs']);
});

test('routing: evidence level and missing information reflect what was really attached', () => {
  assert.equal(evidenceLevel([]), 'none');
  assert.equal(evidenceLevel([{ name: 'x.pdf', kind: 'pdf' }]), 'names-only');
  assert.equal(evidenceLevel([{ name: 'x.pdf', kind: 'pdf', dataUrl: 'data:application/pdf;base64,AAA' }]), 'content');
  assert.equal(evidenceLevel([{ name: 'x.docx', extracted: 'نص' }]), 'content');
  const none = planTask({ request: req(), service: drawing });
  assert.equal(none.evidence, 'none');
  assert.ok(none.missingInformation.some((m) => m.includes('لا توجد مرفقات')));
  const names = planTask({ request: req({ documents: ['a', 'b', 'c', 'd'], attachments: [{ name: 'a', kind: 'pdf' }] }), service: drawing });
  assert.equal(names.evidence, 'names-only');
  assert.ok(names.missingInformation.some((m) => m.includes('بأسمائها فقط')));
});

test('permissions: assigning work outside an agent\'s profile is reported before anything runs', () => {
  const bad = { ...drawing, assignments: { ...drawing.assignments, arch: 'review-boq' } };
  const v = checkPermissions(bad);
  assert.ok(v.length >= 1);
  assert.ok(v.some((x) => x.agentId === 'arch' && x.capability === 'review-boq' && x.stageId === 'execution'));
  const plan = planTask({ request: req(), service: bad });
  assert.ok(plan.violations.length >= 1);
});

test('permissions: restricting an agent in its profile is picked up by the plan', () => {
  const struct = agents.find((a) => a.id === 'struct');
  const saved = [...struct.restrictedTasks];
  try {
    struct.restrictedTasks.push('review-structural-documents');
    const plan = planTask({ request: req(), service: drawing });
    assert.ok(plan.violations.some((x) => x.agentId === 'struct'));
  } finally { struct.restrictedTasks.splice(0, struct.restrictedTasks.length, ...saved); }
});

// ── CollaborationBroker ───────────────────────────────────────
const ask = (over = {}) => ({ from: 'arch', to: 'struct', kind: 'info', question: 'سؤال اختباري؟', reason: 'سبب', ...over });
const broker = (o = {}) => new CollaborationBroker({ allowed: ['arch', 'struct', 'mep', 'bim'], ...o });

test('collaboration: a valid request is accepted and recorded', () => {
  const b = broker();
  assert.equal(b.submit(ask(), 1).ok, true);
  const m = b.accept(ask(), 1);
  assert.equal(m.status, 'pending');
  assert.equal(b.messages.length, 1);
});

test('collaboration: invalid requests are refused (unknown kind, outsider, self, empty, too long)', () => {
  const b = broker({ maxQuestionChars: 50 });
  assert.equal(b.submit(ask({ kind: 'order' }), 1).code, 'bad-kind');
  assert.equal(b.submit(ask({ to: 'qs' }), 1).code, 'not-allowed');
  assert.equal(b.submit(ask({ from: 'cost' }), 1).code, 'not-allowed');
  assert.equal(b.submit(ask({ to: 'arch' }), 1).code, 'self');
  assert.equal(b.submit(ask({ question: '  ' }), 1).code, 'empty');
  assert.equal(b.submit(ask({ question: 'س'.repeat(60) }), 1).code, 'too-long');
  assert.equal(b.submit(null, 1).ok, false);
});

test('collaboration: loop prevention — duplicates, ping-pong between a pair, round and message budgets', () => {
  const b = broker({ maxPerPair: 2, maxRounds: 2, maxMessages: 4 });
  b.accept(ask({ question: 'س1' }), 1);
  assert.equal(b.submit(ask({ question: 'س1' }), 1).code, 'duplicate', 'same question twice');
  assert.equal(b.submit(ask({ question: ' س1 ' }), 1).code, 'duplicate', 'whitespace does not defeat the check');
  b.accept(ask({ from: 'struct', to: 'arch', question: 'س2' }), 2);
  const pair = b.submit(ask({ question: 'س3' }), 2);
  assert.equal(pair.code, 'pair-limit', 'third message between the same two agents');
  assert.equal(pair.escalate, true, 'a refused loop goes to the supervisor');
  assert.equal(b.submit(ask({ to: 'mep', question: 'س4' }), 3).code, 'rounds', 'past the round limit');
  b.accept(ask({ to: 'mep', question: 'a' }), 1); b.accept(ask({ from: 'mep', to: 'bim', question: 'b' }), 1);
  assert.equal(b.messages.length, 4);
  const full = b.submit(ask({ from: 'bim', to: 'mep', question: 'c' }), 1);
  assert.equal(full.code, 'budget');
  assert.equal(full.escalate, true);
});

test('collaboration: escalations are recorded for the supervisor', () => {
  const b = broker();
  const e = b.escalate(ask({ kind: 'conflict' }), 'لم يُحسم');
  assert.equal(b.escalations.length, 1);
  assert.equal(e.reason, 'لم يُحسم');
  assert.equal(e.kind, 'conflict');
});
