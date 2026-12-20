// Shared test helpers. ALL data in these tests is fictional and clearly marked as test data —
// nothing here is an engineering claim, a real code citation, or a real project.
import { WorkflowEngine } from '../src/engine/WorkflowEngine.js';

export const TEST_REQUEST = {
  clientId: 'c1', projectId: 'p1', serviceId: 'drawing-review', priority: 'normal',
  description: '[بيانات اختبار خيالية] طلب مراجعة مخططات للتحقق من سلوك النظام فقط.',
  documents: ['ملف-اختبار-خيالي.pdf'],
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(cond, { timeout = 30000, label = 'condition' } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const v = cond();
    if (v) return v;
    await sleep(15);
  }
  throw new Error(`timeout waiting for ${label}`);
}

/** An engine whose clock runs ~thousands of times faster, so a 12-stage task takes a second or two. */
export function fastEngine(executor) {
  const engine = new WorkflowEngine({ executor });
  engine.setSpeed(3000);
  return engine;
}

/** Run a task up to the supervisor's desk. */
export async function toApproval(engine, request = TEST_REQUEST) {
  const id = engine.createTask(request);
  await waitFor(() => engine.getTask(id).status === 'awaiting_approval', { label: `${id} awaiting approval` });
  return id;
}
