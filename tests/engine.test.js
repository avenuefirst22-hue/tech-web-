// Workflow engine end-to-end with the SimulatedExecutor (fictional data, fast clock):
// supervisor approval, revision loop, rejection, deliverable numbering, collaboration and its limits,
// permission blocking. Each test disposes its engine so the process can exit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimulatedExecutor } from '../src/engine/executors/SimulatedExecutor.js';
import { agents } from '../src/config/agents.js';
import { maxRevisionLoops } from '../src/config/workflow.js';
import { TEST_REQUEST, fastEngine, toApproval, waitFor } from './helpers.js';

async function withEngine(executor, fn) {
  const engine = fastEngine(executor);
  try { await fn(engine); } finally { engine.dispose(); }
}
const sim = () => new SimulatedExecutor();

test('every stage runs and the workflow STOPS at the supervisor — nothing is issued without a decision', async () => {
  await withEngine(sim(), async (engine) => {
    const id = await toApproval(engine);
    const t = engine.getTask(id);
    assert.equal(t.status, 'awaiting_approval');
    assert.equal(t.stages.find((s) => s.id === 'supervisor').status, 'active');
    assert.equal(t.stages.find((s) => s.id === 'issuance').status, 'pending');
    assert.equal(engine.getState().deliverables.length, 0, 'no deliverable before approval');
    assert.ok(t.draft.markdown.includes('مسودة بانتظار اعتماد المشرف الفني'));
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(engine.getTask(id).status, 'awaiting_approval', 'it keeps waiting — no auto-approval');
    assert.equal(engine.getState().deliverables.length, 0);
  });
});

test('approval issues a numbered deliverable (document number + revision code) and logs the decision with its comment', async () => {
  await withEngine(sim(), async (engine) => {
    const id = await toApproval(engine);
    assert.equal(engine.approve(id, 'تعليق اعتماد اختباري'), true);
    await waitFor(() => engine.getTask(id).status === 'completed', { label: 'completed' });
    const [d] = engine.getState().deliverables;
    assert.equal(d.docNo, 'NDA-TEC-DRR-0001');
    assert.equal(d.rev, 'A');
    assert.ok(d.markdown.includes('DEMO · SIMULATED'), 'simulated output is labelled');
    assert.ok(d.markdown.includes('تعليق اعتماد اختباري'), 'supervisor comment is in the deliverable');
    assert.ok(d.markdown.includes('7. قرارات بشرية مطلوبة'));
    const t = engine.getTask(id);
    assert.deepEqual(t.decisions.map((x) => [x.type, x.note]), [['approve', 'تعليق اعتماد اختباري']]);
    assert.ok(engine.getState().activity.some((a) => a.type === 'approval' && a.text.includes('اعتمد المشرف')), 'decision is in the activity log');
    // numbering continues for the next task
    const id2 = await toApproval(engine);
    engine.approve(id2);
    await waitFor(() => engine.getTask(id2).status === 'completed');
    assert.equal(engine.getState().deliverables[0].docNo, 'NDA-TEC-DRR-0002');
  });
});

test('revision loops back exactly once, then issues Rev B; a second request is refused', async () => {
  await withEngine(sim(), async (engine) => {
    assert.equal(maxRevisionLoops, 1);
    const id = await toApproval(engine);
    assert.equal(engine.requestRevision(id, 'تعديل اختباري مطلوب'), true);
    await waitFor(() => { const t = engine.getTask(id); return t.revisionCount === 1 && t.status === 'awaiting_approval'; }, { label: 'back at approval after revision' });
    assert.equal(engine.getTask(id).supervisorNote, 'تعديل اختباري مطلوب');
    assert.equal(engine.requestRevision(id, 'مرة ثانية'), false, 'revision budget is exhausted');
    assert.equal(engine.getTask(id).status, 'awaiting_approval', 'still waiting for a decision');
    engine.approve(id);
    await waitFor(() => engine.getTask(id).status === 'completed');
    const d = engine.getState().deliverables[0];
    assert.equal(d.rev, 'B');
    assert.equal(d.docNo, 'NDA-TEC-DRR-0001');
    assert.ok(d.markdown.includes('تعديل اختباري مطلوب'), 'the revision request is recorded in the deliverable');
    assert.deepEqual(engine.getTask(id).decisions.map((x) => x.type), ['revise', 'approve']);
  });
});

test('rejection ends the task with no deliverable and logs the reason', async () => {
  await withEngine(sim(), async (engine) => {
    const id = await toApproval(engine);
    engine.reject(id, 'سبب رفض اختباري');
    await waitFor(() => engine.getTask(id).status === 'rejected');
    assert.equal(engine.getState().deliverables.length, 0);
    assert.equal(engine.getTask(id).decisions[0].type, 'reject');
    assert.ok(engine.getState().activity.some((a) => a.text.includes('سبب رفض اختباري')));
  });
});

test('decisions only exist while a task is waiting; comments can be added any time', async () => {
  await withEngine(sim(), async (engine) => {
    const id = engine.createTask(TEST_REQUEST);
    assert.equal(engine.approve(id), false, 'cannot approve a task that has not reached the supervisor');
    assert.equal(engine.getTask(id).decisions.length, 0);
    assert.equal(engine.addComment(id, 'تعليق مبكر'), true);
    assert.equal(engine.addComment(id, '   '), false);
    assert.equal(engine.getTask(id).comments.length, 1);
    await waitFor(() => engine.getTask(id).status === 'awaiting_approval');
    assert.equal(engine.approve('T-999'), false);
  });
});

test('agents hold no approval power: an agent id can never resolve the supervisor stage', async () => {
  await withEngine(sim(), async (engine) => {
    const id = await toApproval(engine);
    assert.equal(typeof engine.approve, 'function');
    for (const a of agents) assert.ok(!('approve' in a) && !('sign' in a));
    assert.equal(engine.getTask(id).status, 'awaiting_approval');
  });
});

test('collaboration: requests are brokered, logged, and unresolved conflicts reach the supervisor', async () => {
  await withEngine(sim(), async (engine) => {
    const id = await toApproval(engine);
    const t = engine.getTask(id);
    assert.equal(t.collab.length, 2);
    assert.deepEqual(t.collab.map((m) => [m.from, m.to, m.status]), [['arch', 'struct', 'resolved'], ['mep', 'bim', 'unresolved']]);
    assert.ok(t.collab.every((m) => m.source === 'simulated'), 'simulated answers are labelled as such');
    assert.equal(t.escalations.length, 1, 'only the unresolved conflict is escalated');
    assert.equal(t.escalations[0].from, 'mep');
    const feed = engine.getState().activity.filter((a) => a.type === 'collab');
    assert.ok(feed.length >= 4, 'every request and answer is logged');
    assert.ok(t.draft.markdown.includes('مُصعَّد إلى المشرف الفني'));
    assert.ok(t.draft.markdown.includes('تبادل بين التخصصات'));
  });
});

test('collaboration: an agent walks to the agent it asks, then returns', async () => {
  await withEngine(sim(), async (engine) => {
    const id = engine.createTask(TEST_REQUEST);
    const seen = new Set();
    const off = engine.subscribe(() => { const loc = engine.getState().agents.arch.location; if (loc.type === 'agent') seen.add(loc.agentId); });
    await waitFor(() => engine.getTask(id).status === 'awaiting_approval');
    off();
    assert.ok(seen.has('struct'), 'arch moved to struct while collaborating');
  });
});

/** An executor whose agents keep asking follow-ups forever — the broker must cut it off. */
class ChattyExecutor extends SimulatedExecutor {
  constructor() { super(); this.answers = 0; }
  async execute(input) {
    const r = await super.execute(input);
    if (input.stage.id !== 'collaboration') return r;
    return { ...r, requests: [{ from: 'arch', to: 'struct', kind: 'info', question: 'سؤال أول؟', reason: 'اختبار' }] };
  }
  async answer() { this.answers++; return { answer: 'جواب ثم سؤال', resolved: true, followUp: `سؤال متابعة ${this.answers}؟`, source: 'simulated' }; }
}

test('collaboration: runaway follow-ups are cut off by the round / pair limits and escalated', async () => {
  const ex = new ChattyExecutor();
  await withEngine(ex, async (engine) => {
    const id = await toApproval(engine);
    const t = engine.getTask(id);
    assert.ok(ex.answers <= 2, `expected at most 2 answers, got ${ex.answers}`);
    assert.ok(t.collab.length <= 2);
    assert.ok(t.escalations.length >= 1, 'the cut-off is escalated, not silently dropped');
    assert.ok(engine.getState().activity.some((a) => a.type === 'collab' && a.text.includes('رُفض طلب تعاون')));
  });
});

test('collaboration: a request to an agent outside the task is refused', async () => {
  class Outsider extends SimulatedExecutor {
    async execute(input) {
      const r = await super.execute(input);
      return input.stage.id === 'collaboration' ? { ...r, requests: [{ from: 'arch', to: 'cost', kind: 'info', question: 'سؤال لخارج المهمة؟', reason: 'x' }] } : r;
    }
  }
  await withEngine(new Outsider(), async (engine) => {
    const id = await toApproval(engine);
    assert.equal(engine.getTask(id).collab.length, 0);
    assert.ok(engine.getState().activity.some((a) => a.text.includes('رُفض طلب تعاون')));
  });
});

test('orchestration: an agent named in the request joins as a consulted discipline and is logged in the plan', async () => {
  await withEngine(sim(), async (engine) => {
    const id = await toApproval(engine, { ...TEST_REQUEST, description: '[اختبار] نحتاج رأي مهندس الكميات في الكميات التقريبية' });
    const t = engine.getTask(id);
    assert.deepEqual(t.plan.extras.map((e) => e.agentId), ['qs']);
    assert.ok(t.stages.find((s) => s.id === 'collaboration').actorIds.includes('qs'));
    assert.ok(engine.getState().activity.some((a) => a.type === 'plan' && a.text.includes('الكميات')));
    assert.ok(t.stages.find((s) => s.id === 'scope').output.includes('مستشار'), 'the plan is part of the scope output');
  });
});

test('permissions: a stage is NOT executed (and is escalated) when an assigned agent is restricted from it', async () => {
  const struct = agents.find((a) => a.id === 'struct');
  const saved = [...struct.restrictedTasks];
  // struct is the PRIMARY of a material submittal, performing 'review-material-submittal'
  struct.restrictedTasks.push('review-material-submittal');
  try {
    await withEngine(sim(), async (engine) => {
      const id = await toApproval(engine, { ...TEST_REQUEST, serviceId: 'material-submittal' });
      const t = engine.getTask(id);
      const exec = t.stages.find((s) => s.id === 'execution');
      assert.equal(exec.source, 'blocked');
      assert.ok(exec.summary.includes('لم تُنفَّذ'));
      assert.ok(t.escalations.some((e) => e.question.includes('لم تُنفَّذ')));
      assert.ok(t.plan.violations.length > 0, 'detected at planning time as well');
      assert.ok(engine.getState().activity.some((a) => a.text.includes('⛔')));
    });
  } finally { struct.restrictedTasks.splice(0, struct.restrictedTasks.length, ...saved); }
});

test('simulated results carry a source and the badge flag stays simulated', async () => {
  await withEngine(sim(), async (engine) => {
    const id = await toApproval(engine);
    assert.equal(engine.getState().simulated, true);
    const t = engine.getTask(id);
    assert.ok(t.stages.filter((s) => s.status === 'done').every((s) => s.source === 'simulated'));
    assert.equal(t.usage.calls, 0);
    assert.equal(t.apiErrors, 0);
  });
});
