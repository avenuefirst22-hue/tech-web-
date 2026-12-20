// Fictional fixtures. Nothing here is real engineering content, a real code citation or a real project.
export const FAKE_OPENAI_KEY = 'sk-test-FAKE-0000000000000000';
export const FAKE_CLAUDE_KEY = 'sk-ant-api03-FAKE-TEST-0000000000';
export const FAKE_CLAUDE_MODEL = 'test-model-fictional';

/** A model reply (JSON string) in the report schema. D1 exists in the tests' manifests; D9 never does. */
export const reportObject = (over = {}) => ({
  summary: 'ملخص اختبار خيالي', speech: 'تم', methodology: 'مراجعة على بيانات اختبار خيالية فقط',
  findings: [
    { id: 'F-1', severity: 'high', statement: 'ملاحظة اختبار خيالية مدعومة', evidence: [{ docId: 'D1', locator: 'ورقة 1' }], recommendation: 'إجراء اختباري' },
    { id: 'F-2', severity: 'medium', statement: 'ملاحظة تستشهد بوثيقة غير موجودة', evidence: [{ docId: 'D9', locator: 'x' }], recommendation: 'تحقق' },
  ],
  observations: ['ملاحظة عامة اختبارية'],
  nonconformities: [{ statement: 'عدم مطابقة اختبارية', requirement: 'متطلب اختباري', evidence: [{ docId: 'D1', locator: 'قسم 2' }] }],
  missingInformation: ['وثيقة ناقصة اختبارية'], recommendations: ['توصية اختبارية'], references: ['مرجع اختباري مُقدَّم نصاً'],
  confidence: { level: 'high', limitations: ['حد اختباري'] }, humanDecisions: ['قرار اختباري للمشرف'],
  collaborationRequests: [
    { to: 'struct', kind: 'info', question: 'سؤال اختباري؟', reason: 'سبب اختباري' },
    { to: 'nobody', kind: 'info', question: 'إلى وكيل غير موجود', reason: 'y' },
    { to: 'arch', kind: 'info', question: 'إلى نفسه', reason: 'z' },
  ],
  ...over,
});
export const reportJson = (over) => JSON.stringify(reportObject(over));

export const stepBody = (over = {}) => ({
  op: 'step', agentId: 'arch', stageId: 'execution', taskId: 'T-001', serviceId: 'drawing-review', projectId: 'p1', priority: 'normal',
  description: '[بيانات اختبار خيالية]', documents: [{ code: 'TST-1', title: 'ملف-اختبار-خيالي.pdf', type: 'مخطط' }],
  files: [], excerpts: [{ name: 'ملف-اختبار-خيالي.pdf', text: 'نص اختبار خيالي مستخرج' }], previous: {}, plan: null, ...over,
});

/** OpenAI chat-completions response shape. */
export const openaiOk = (content, usage = { prompt_tokens: 11, completion_tokens: 7 }) => ({
  ok: true, status: 200, headers: { get: () => null },
  json: async () => ({ model: 'test-openai-model', choices: [{ message: { content }, finish_reason: 'stop' }], usage }),
  text: async () => '',
});
export const httpError = (status, text = 'error', retryAfter = null) => ({
  ok: false, status, headers: { get: (k) => (k.toLowerCase() === 'retry-after' ? retryAfter : null) }, text: async () => text, json: async () => ({}),
});

/** Anthropic Messages response shape. */
export const claudeOk = (text, over = {}) => ({
  content: [{ type: 'text', text }], stop_reason: 'end_turn', model: FAKE_CLAUDE_MODEL,
  usage: { input_tokens: 10, output_tokens: 5 }, ...over,
});
export const sdkError = (status, message = 'error', headers = {}) => Object.assign(new Error(message), { status, headers });

/** Fake Anthropic client that replays `script` (values or functions or Errors) in order. */
export function fakeClaude(script) {
  const calls = [];
  const client = {
    messages: {
      create: async (params) => {
        calls.push(params);
        const step = script[Math.min(calls.length - 1, script.length - 1)];
        const v = typeof step === 'function' ? await step(params) : step;
        if (v instanceof Error) throw v;
        return v;
      },
    },
  };
  return { calls, createClient: async () => client };
}
