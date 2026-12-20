// Phase 4 — lifecycle (derived), quality gates, BLOCKED inputs, audit. Fictional data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lifecycleOf, canTransition, LIFECYCLE, TERMINAL } from '../src/engine/lifecycle.js';
import { evaluateGates, inputBlocker } from '../src/engine/qualityGates.js';
import { execute } from '../src/calc/registry.js';
import '../src/calc/modules.js';
import { SimulatedExecutor } from '../src/engine/executors/SimulatedExecutor.js';
import { TEST_REQUEST, fastEngine, toApproval, waitFor } from './helpers.js';
import { services } from '../src/config/services.js';

const svc = services.find((s) => s.id === 'drawing-review');

test('lifecycle is derived from the real engine state and reaches ISSUED; every stage maps to a named state', async () => {
  const engine = fastEngine(new SimulatedExecutor());
  try {
    const seen = new Set();
    const un = engine.subscribe(() => { const t = engine.getState().tasks[0]; if (t) seen.add(lifecycleOf(t)); });
    const id = await toApproval(engine);
    assert.equal(lifecycleOf(engine.getTask(id)), 'SUPERVISOR_APPROVAL');
    engine.approve(id, '');
    await waitFor(() => engine.getTask(id).status === 'completed');
    assert.equal(lifecycleOf(engine.getTask(id)), 'ISSUED');
    un();
    for (const s of ['CREATED', 'IN_PROGRESS', 'COLLABORATION', 'TECHNICAL_REVIEW', 'SUPERVISOR_APPROVAL', 'ISSUED']) assert.ok(seen.has(s), `saw ${s}`);
    assert.ok(LIFECYCLE.every((s) => typeof s === 'string'));
  } finally { engine.dispose(); }
});

test('transitions: forward only, revision loop allowed, terminal states are final, cancel always allowed before the end', () => {
  assert.equal(canTransition('CREATED', 'INPUT_VALIDATION'), true);
  assert.equal(canTransition('IN_PROGRESS', 'CREATED'), false);
  assert.equal(canTransition('SUPERVISOR_APPROVAL', 'REVISION_REQUIRED'), true);
  assert.equal(canTransition('SUPERVISOR_APPROVAL', 'REJECTED'), true);
  assert.equal(canTransition('IN_PROGRESS', 'REJECTED'), false, 'only the supervisor stage can reject');
  assert.equal(canTransition('IN_PROGRESS', 'CANCELLED'), true);
  for (const t of TERMINAL) assert.equal(canTransition(t, 'IN_PROGRESS'), false, `${t} is final`);
  assert.equal(canTransition('BLOCKED', 'INPUT_VALIDATION'), true, 'a blocked task can resume');
  assert.equal(canTransition('BLOCKED', 'APPROVED'), false, 'a blocked task cannot jump to approved');
  assert.equal(canTransition('FAILED', 'ISSUED'), false);
});

test('a task with NO documents is BLOCKED (not guessed): the supervisor supplies inputs and it resumes; or cancels', async () => {
  const engine = fastEngine(new SimulatedExecutor());
  try {
    const id = engine.createTask({ ...TEST_REQUEST, documents: [], attachments: [] });
    await waitFor(() => engine.getTask(id).status === 'blocked', { label: 'blocked' });
    const t = engine.getTask(id);
    assert.equal(lifecycleOf(t), 'BLOCKED');
    assert.match(t.blocker.reason, /لا مستندات/);
    assert.ok(t.blocker.missing.length > 0, 'it says exactly what is missing');
    assert.equal(t.stages.find((s) => s.id === 'scope').status, 'pending', 'nothing downstream ran');
    assert.equal(engine.resolveBlock(id, { type: 'provide', documents: ['  '] }).ok, false, 'an empty answer is refused');
    assert.equal(engine.resolveBlock(id, { type: 'provide', documents: ['مخطط-اختبار-خيالي.pdf'] }).ok, true);
    await waitFor(() => engine.getTask(id).status === 'awaiting_approval', { label: 'resumed' });
    assert.deepEqual(engine.getTask(id).request.documents, ['مخطط-اختبار-خيالي.pdf']);
    assert.ok(engine.getState().activity.some((a) => a.text.includes('أُضيفت مدخلات')), 'audited');

    const id2 = engine.createTask({ ...TEST_REQUEST, documents: [], attachments: [] });
    await waitFor(() => engine.getTask(id2).status === 'blocked');
    engine.resolveBlock(id2, { type: 'cancel' });
    await waitFor(() => engine.getTask(id2).status === 'cancelled');
    assert.equal(engine.resolveBlock(id2, { type: 'cancel' }).ok, false);
  } finally { engine.dispose(); }
});

test('quality gates: all nine are evaluated and reach the supervisor with the draft', async () => {
  const engine = fastEngine(new SimulatedExecutor());
  try {
    engine.setHealthProvider(() => ({ conflicts: [{ severity: 'error', message: 'تعارض اختباري في المراجعات' }], issues: [] }));
    const id = await toApproval(engine);
    const { gates, checklist, passed } = engine.getTask(id).draft.gates;
    assert.equal(gates.length, 9);
    assert.deepEqual(gates.map((g) => g.id), ['inputs', 'refs-exist', 'calc-repro', 'units-assumptions', 'evidence', 'revisions', 'readable', 'limitations', 'no-certification']);
    assert.equal(gates.find((g) => g.id === 'revisions').status, 'fail');
    assert.equal(passed, false, 'a conflicting-revision error means the checklist does not pass');
    assert.match(checklist, /قائمة فحص الجودة/);
    assert.equal(gates.find((g) => g.id === 'calc-repro').status, 'na');
  } finally { engine.dispose(); }
});

test('gates: invalid or non-reproducible calculations fail critically; clean ones pass', () => {
  const good = execute('area.rectangle', { length: 2, width: 3 });
  const bad = execute('area.rectangle', { length: 2 });
  const tampered = { ...good, output: 99 };
  const base = { task: { request: { documents: ['a'], attachments: [] }, plan: { missingInformation: [] } }, service: svc, reports: [] };
  assert.equal(evaluateGates({ ...base, calcs: [good] }).gates.find((g) => g.id === 'calc-repro').status, 'pass');
  const f1 = evaluateGates({ ...base, calcs: [bad] });
  assert.equal(f1.gates.find((g) => g.id === 'calc-repro').status, 'fail');
  assert.equal(f1.critical.length, 1); assert.equal(f1.passed, false);
  assert.equal(evaluateGates({ ...base, calcs: [tampered] }).gates.find((g) => g.id === 'calc-repro').status, 'fail');
});

test('gates: unsupported findings and missing inputs are surfaced, not hidden', () => {
  const reports = [{ agentId: 'arch', report: { findings: [{ id: 'F-1', severity: 'major', statement: 'x', evidence: [], supported: false }], nonconformities: [], confidence: { level: 'low', limitations: ['أُسقط 2 دليل أشار إلى وثيقة'] } } }];
  const r = evaluateGates({ task: { request: { documents: ['a'], attachments: [] }, plan: { missingInformation: ['مخططات MEP'] } }, service: svc, reports });
  assert.equal(r.gates.find((g) => g.id === 'evidence').status, 'warn');
  assert.equal(r.gates.find((g) => g.id === 'refs-exist').status, 'warn');
  assert.equal(r.gates.find((g) => g.id === 'inputs').status, 'warn');
  assert.ok(inputBlocker({ task: { request: { documents: [], attachments: [] } }, service: svc }));
  assert.equal(inputBlocker({ task: { request: { documents: ['x'], attachments: [] } }, service: svc }), null);
});
