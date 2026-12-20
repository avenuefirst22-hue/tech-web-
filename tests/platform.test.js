// Phase 5 pure-logic modules: RBAC, jobs, notifications, monitoring, env validation. Fictional data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { can, assertCan, visibleProjects, canApproveDeliverable, ROLES, PERMISSIONS } from '../src/platform/rbac.js';
import { JobQueue } from '../src/platform/jobs.js';
import { deriveNotifications, unreadCount } from '../src/platform/notifications.js';
import { engineeringMetrics, aiMetrics, alerts } from '../src/platform/monitor.js';
import { validateEnv } from '../src/platform/envcheck.js';
import { SimulatedExecutor } from '../src/engine/executors/SimulatedExecutor.js';
import { TEST_REQUEST, fastEngine, toApproval, waitFor } from './helpers.js';

const U = (roles, projects = [], extra = {}) => ({ id: `u-${roles[0]}`, roles, projects, ...extra });

test('RBAC: each role gets exactly its powers; project membership is enforced; supervisor sees all projects', () => {
  const sup = U(['supervisor']); const eng = U(['engineer'], ['p1']); const dc = U(['doc-controller'], ['p1']); const mgmt = U(['management'], ['p1']); const adm = U(['admin']);
  assert.equal(can(sup, 'task.approve', { projectId: 'anything' }).ok, true);
  assert.equal(can(eng, 'task.approve', { projectId: 'p1' }).reason, 'role-denied');
  assert.equal(can(eng, 'task.create', { projectId: 'p1' }).ok, true);
  assert.equal(can(eng, 'task.create', { projectId: 'p2' }).reason, 'not-a-member', 'project isolation');
  assert.equal(can(eng, 'task.create').reason, 'project-required');
  assert.equal(can(dc, 'doc.revision', { projectId: 'p1' }).ok, true);
  assert.equal(can(dc, 'task.approve', { projectId: 'p1' }).ok, false);
  assert.equal(can(mgmt, 'dashboard.view', { projectId: 'p1' }).ok, true);
  assert.equal(can(mgmt, 'task.approve', { projectId: 'p1' }).ok, false, 'management has no technical approval by default');
  assert.equal(can({ ...mgmt, grants: ['task.approve'] }, 'task.approve', { projectId: 'p1' }).ok, true, '…unless explicitly granted');
  assert.equal(can(adm, 'user.manage').ok, true);
  assert.equal(can(adm, 'task.approve', { projectId: 'p1' }).ok, false, 'separation of duties: admin cannot approve technical work');
  assert.equal(can(adm, 'doc.download', { projectId: 'p1' }).ok, false, 'admin cannot read project documents');
  assert.equal(can(sup, 'user.manage').ok, false, 'supervisor does not manage users');
  assert.equal(can(null, 'task.create').ok, false); assert.equal(can({ id: 'x', roles: [] }, 'task.create', { projectId: 'p1' }).reason, 'no-role'); assert.equal(can(sup, 'nope').reason, 'unknown');
  assert.throws(() => assertCan(eng, 'task.approve', { projectId: 'p1' }), (e) => e.code === 'forbidden');
  assert.deepEqual(visibleProjects(eng, [{ id: 'p1' }, { id: 'p2' }]).map((p) => p.id), ['p1']);
  assert.equal(visibleProjects(sup, [{ id: 'p1' }, { id: 'p2' }]).length, 2);
  assert.equal(visibleProjects(null, [{ id: 'p1' }]).length, 0);
  assert.ok(ROLES.every((r) => r) && Object.keys(PERMISSIONS).length > 25);
});

test('RBAC: an AI agent can never approve, issue, change permissions/instructions or read audit — even if "granted"', () => {
  const agent = { id: 'agent-qaqc', kind: 'agent', roles: ['supervisor'], projects: ['p1'], grants: ['task.approve', 'audit.view', 'permission.manage', 'instruction.approve'] };
  for (const p of ['task.approve', 'deliverable.issue', 'permission.manage', 'user.manage', 'agent.config', 'instruction.approve', 'instruction.deploy', 'audit.view', 'project.members']) {
    assert.equal(can(agent, p, { projectId: 'p1' }).reason, 'agent-forbidden', p);
  }
  assert.equal(can(agent, 'task.review', { projectId: 'p1' }).ok, true, 'it may still do ordinary work');
  const t = { request: { projectId: 'p1' } };
  assert.equal(canApproveDeliverable(U(['supervisor']), t).ok, true);
  assert.equal(canApproveDeliverable(U(['supervisor']), t, { preparedBy: ['u-supervisor'] }).reason, 'self-approval');
  assert.equal(canApproveDeliverable(agent, t).ok, false);
});

test('jobs: dedupe by key, retry up to the limit, timeout, history without payload, cancel, restart recovery', async () => {
  let calls = 0;
  const q = new JobQueue({ maxAttempts: 3, timeoutMs: 50 });
  q.registerHandler('index', async (p) => { calls++; if (calls < 3) throw new Error('فشل مؤقت'); return { indexed: p.n }; });
  q.registerHandler('slow', () => new Promise(() => {}));
  q.registerHandler('boom', async () => { throw new Error('دائم'); });

  const a = q.enqueue({ type: 'index', key: 'doc-1', payload: { n: 5 } });
  const dup = q.enqueue({ type: 'index', key: 'doc-1', payload: { n: 5 } });
  assert.equal(dup.duplicate, true); assert.equal(dup.id, a.id); assert.equal(q.list().length, 1);
  await q.drain();
  assert.equal(q.get(a.id).status, 'succeeded'); assert.equal(q.get(a.id).attempts, 3); assert.deepEqual(q.get(a.id).result, { indexed: 5 });
  assert.ok(q.get(a.id).history.some((h) => h.event === 'retry-scheduled'));
  assert.equal(q.enqueue({ type: 'index', key: 'doc-1' }).duplicate, undefined, 'a finished key can be queued again');

  const s = q.enqueue({ type: 'slow', maxAttempts: 1 }); const b = q.enqueue({ type: 'boom', maxAttempts: 2 }); const u = q.enqueue({ type: 'unknown' });
  await q.drain();
  assert.equal(q.get(s.id).status, 'failed'); assert.equal(q.get(s.id).error.code, 'timeout');
  assert.equal(q.get(b.id).status, 'failed'); assert.equal(q.get(b.id).attempts, 2, 'retry limit respected');
  assert.equal(q.get(u.id).status, 'failed'); assert.equal(q.get(u.id).attempts, 1, 'no handler = fatal, no retry');
  assert.ok(!JSON.stringify(q.get(b.id).history).includes('payload'));

  const c = q.enqueue({ type: 'index', payload: { n: 1 } });
  assert.equal(q.cancel(c.id), true); assert.equal(q.get(c.id).status, 'cancelled'); assert.equal(q.cancel('nope'), false);

  // recovery: a job 'running' when the process died is re-queued with an 'interrupted' entry
  const q2 = new JobQueue(); q2.registerHandler('index', async (p) => ({ indexed: p.n }));
  const j = q2.enqueue({ type: 'index', payload: { n: 9 } }); q2.get(j.id).status = 'running';
  const snap = q2.snapshot();
  const q3 = new JobQueue(); q3.registerHandler('index', async (p) => ({ indexed: p.n }));
  assert.equal(q3.restore(snap), 1);
  assert.ok(q3.get(j.id).history.some((h) => h.event === 'interrupted'));
  await q3.drain(); assert.equal(q3.get(j.id).status, 'succeeded');
  assert.equal(q3.stats().succeeded, 1);
});

test('notifications derive from REAL state only; none for an empty office; project isolation; read state', async () => {
  assert.deepEqual(deriveNotifications({ tasks: [], deliverables: [] }), []);
  const engine = fastEngine(new SimulatedExecutor());
  try {
    const blocked = engine.createTask({ ...TEST_REQUEST, documents: [], attachments: [] });
    await waitFor(() => engine.getTask(blocked).status === 'blocked');
    let n = deriveNotifications(engine.getState());
    const types = n.map((x) => x.type);
    assert.ok(types.includes('task-assigned') && types.includes('task-blocked') && types.includes('missing-documents'));
    assert.ok(n.every((x) => x.link.startsWith('#task/') && x.projectId && x.at));
    engine.resolveBlock(blocked, { type: 'cancel' });
    const id = await toApproval(engine);
    n = deriveNotifications(engine.getState());
    assert.ok(n.some((x) => x.type === 'approval-requested' && x.taskId === id));
    assert.equal(unreadCount(n), n.length);
    const read = new Set([n[0].id]);
    assert.equal(unreadCount(deriveNotifications(engine.getState(), { readIds: read })), n.length - 1);
    assert.deepEqual(deriveNotifications(engine.getState(), { allowedProjects: ['other-project'] }), [], 'a user outside the project gets nothing');
    engine.approve(id, '');
    await waitFor(() => engine.getTask(id).status === 'completed');
    assert.ok(deriveNotifications(engine.getState()).some((x) => x.type === 'deliverable-approved'));
  } finally { engine.dispose(); }
});

test('monitoring: counts from real state, null (not 0) when unknown, cost only with a supplied price table, no secrets', async () => {
  const engine = fastEngine(new SimulatedExecutor());
  try {
    const id = await toApproval(engine);
    const m = engineeringMetrics(engine.getState());
    assert.equal(m.pendingReviews, 1); assert.equal(m.open, 1); assert.equal(m.blocked, 0); assert.equal(m.approvedDeliverables, 0);
    assert.equal(engineeringMetrics(engine.getState(), { now: Date.now() + 48 * 3600e3 }).overdue, 1);
    const ai = aiMetrics(engine.getState());
    assert.equal(ai.completedExecutions, 0, 'simulated stages are not counted as live executions');
    assert.equal(ai.avgExecutionMs, null); assert.equal(ai.tokens, null); assert.equal(ai.estimatedCost, null);
    // synthetic live state to verify the arithmetic
    const state = { tasks: [{ apiErrors: 1, stages: [{ source: 'live', provider: 'p', model: 'm', usage: { inputTokens: 1000, outputTokens: 500 }, startedAt: 0, endedAt: 2000 }] }] };
    const ai2 = aiMetrics(state, { prices: { 'p/m': { in: 2, out: 10 } } });
    assert.equal(ai2.avgExecutionMs, 2000); assert.deepEqual(ai2.tokens, { input: 1000, output: 500 }); assert.equal(ai2.estimatedCost, (1000 * 2 + 500 * 10) / 1e6); assert.equal(ai2.costComplete, true);
    assert.equal(aiMetrics(state, { prices: {} }).costComplete, false, 'unknown price → cost flagged incomplete');
    const al = alerts({ state, health: { ai: false, database: undefined, storage: false }, jobs: { failed: 2 }, unauthorizedAttempts: 3 });
    assert.deepEqual(al.map((a) => a.code).sort(), ['ai-provider-down', 'jobs-failed', 'storage-down', 'unauthorized']);
    assert.ok(!JSON.stringify([m, ai, al]).match(/sk-|api[_-]?key|password/i));
    assert.ok(id);
  } finally { engine.dispose(); }
});

test('env validation: names only, production demands what it needs, VITE_ secrets are rejected', () => {
  assert.equal(validateEnv({}, { mode: 'development' }).ok, true);
  assert.ok(validateEnv({}, { mode: 'development' }).warnings.length);
  const p = validateEnv({}, { mode: 'production' });
  assert.equal(p.ok, false); assert.ok(p.missing.some((m) => m.includes('OPENAI_API_KEY')) && p.missing.includes('VITE_SUPABASE_URL'));
  assert.equal(validateEnv({ OPENAI_API_KEY: 'x', VITE_SUPABASE_URL: 'u', VITE_SUPABASE_PUBLISHABLE_KEY: 'k', SUPERVISOR_EMAILS: 'a@b.c' }, { mode: 'production' }).ok, true);
  assert.ok(validateEnv({ OPENAI_API_KEY: 'x', VITE_SUPABASE_URL: 'u', VITE_SUPABASE_PUBLISHABLE_KEY: 'k' }, { mode: 'production' }).missing.some((m) => m.startsWith('SUPERVISOR_EMAILS')));
  assert.ok(validateEnv({ VITE_OPENAI_API_KEY: 'secret-value' }, { mode: 'development' }).missing.some((m) => m.startsWith('VITE_OPENAI_API_KEY')));
  assert.ok(validateEnv({ ANTHROPIC_API_KEY: 'x' }, { mode: 'development' }).missing.includes('ANTHROPIC_MODEL'));
  assert.ok(!JSON.stringify(validateEnv({ OPENAI_API_KEY: 'sk-super-secret-123' })).includes('sk-super-secret-123'), 'values never appear in the report');
});
