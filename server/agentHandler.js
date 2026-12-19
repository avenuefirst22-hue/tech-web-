// ─────────────────────────────────────────────────────────────
// Backend logic for real agents. Runs in Node only (Vite dev middleware
// locally, Vercel functions in production). The API key lives HERE, never
// in the browser. The client sends ids + facts; this file builds the prompt
// from the same config files the UI uses.
// ─────────────────────────────────────────────────────────────
import { agents } from '../src/config/agents.js';
import { services } from '../src/config/services.js';
import { clients, projects, priorities } from '../src/config/demo.js';
import { stages } from '../src/config/workflow.js';
import { brand } from '../src/config/brand.js';

const agentById = Object.fromEntries(agents.map((a) => [a.id, a]));
const serviceById = Object.fromEntries(services.map((s) => [s.id, s]));
const projectById = Object.fromEntries(projects.map((p) => [p.id, p]));
const clientById = Object.fromEntries(clients.map((c) => [c.id, c]));
const priorityById = Object.fromEntries(priorities.map((p) => [p.id, p]));
const stageById = Object.fromEntries(stages.map((s) => [s.id, s]));

// Live agents are reported available only to an authorised caller, so everyone
// else (not signed in, not an approved supervisor) just sees simulated mode.
export const health = (env, auth = { ok: true }) => ({ openai: !!env.OPENAI_API_KEY && auth.ok, anthropic: false });

// What each stage should produce. The model only sees the request text and
// document METADATA (names/codes) — not file contents — so it must not
// invent findings about drawings it has not seen.
const GUIDE = {
  scope: 'حدّد نطاق العمل بنقاط واضحة، وما المطلوب توفيره من معلومات إضافية، وربطه بمعايير القبول.',
  governance: 'نفّذ فحص بوابة الحوكمة: اكتمال المعلومات والمرفقات والصلاحيات، وأي نواقص أو مخاطر تمنع البدء. قرّر: اجتياز أو اجتياز مشروط أو عدم اجتياز.',
  execution: 'نفّذ المراجعة التخصصية الأولية ضمن اختصاصك. المتاح لك وصف الطلب وأسماء الوثائق فقط (إلا إذا أُرفقت الصور/الملفات فاقرأها واذكر ما تراه فيها فعلاً): قدّم قائمة فحوص ومخاطر محتملة وما يجب التحقق منه على الوثائق، مصنّفة (عالية/متوسطة/منخفضة) مع الإجراء المطلوب. اذكر الافتراضات صراحةً.',
  collaboration: 'قدّم ملاحظات تخصصك على عمل الوكيل الرئيسي: نقاط التعارض أو الاعتماد المتبادل المحتملة مع تخصصك وما تحتاجه منه.',
  review: 'راجع مخرجات المراحل السابقة مقابل معايير القبول. اذكر الملاحظات مصنّفة (جوهرية/ثانوية) مع الإجراء المطلوب، وما إذا كان المخرج جاهزاً.',
  revision: 'عالج ملاحظات المراجعة الفنية (أو ملاحظة المشرف الفني إن وُجدت) واذكر ما تغيّر في المخرج.',
  compliance: 'افحص مطابقة المخرج للمراجع المعيارية ومعايير القبول: البنود المستوفاة والنواقص، والتوصية النهائية للمشرف.',
};

const SCHEMA = {
  name: 'stage_result',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'output', 'speech'],
    properties: {
      summary: { type: 'string', description: 'سطر واحد (حتى 120 حرفاً) يلخص النتيجة' },
      output: { type: 'string', description: 'نص Markdown مختصر (حتى 220 كلمة)' },
      speech: { type: 'string', description: 'جملة قصيرة (حتى 80 حرفاً) تظهر كفقاعة كلام' },
    },
  },
};

const clip = (s, n) => (s && s.length > n ? s.slice(0, n) + '…' : s || '');

function systemPrompt(agent) {
  return [
    `أنت «${agent.name}» (${agent.title}) في المكتب الفني لشركة ${brand.company} للتطوير العقاري.`,
    `مسؤولياتك: ${agent.responsibilities.join('؛ ')}.`,
    agent.instructions && !agent.instructions.startsWith('TODO') ? `تعليمات المكتب: ${agent.instructions}` : '',
    'اكتب بالعربية الفصحى المهنية المختصرة. أنت مساعد للمهندس المشرف ولست صاحب القرار النهائي.',
    'قاعدة صارمة: لا تختلق أرقام لوحات أو أبعاداً أو نتائج اختبارات أو بنوداً من العقد لم تُعطَ لك. إن لم تتوفر معلومة فاذكر أنها تحتاج تحققاً.',
    'أعد JSON فقط وفق المخطط المطلوب.',
  ].filter(Boolean).join('\n');
}

function userPrompt(b) {
  const service = serviceById[b.serviceId];
  const project = projectById[b.projectId];
  const client = clientById[project.clientId];
  const stage = stageById[b.stageId];
  const prev = Object.entries(b.previous || {})
    .filter(([, v]) => v && (v.summary || v.output))
    .map(([k, v]) => `• ${stageById[k]?.name || k}: ${clip(v.summary, 200)}\n${clip(v.output, 900)}`)
    .join('\n');
  const excerpts = (Array.isArray(b.excerpts) ? b.excerpts : []).slice(0, 4)
    .map((e) => `--- ${clip(String(e?.name || 'ملف'), 80)} ---\n${clip(String(e?.text || ''), 4000)}`).join('\n');
  const docs = (b.documents || []).map((d) => `- ${d.code ? d.code + ' ' : ''}${d.title}${d.type ? ` (${d.type})` : ''}`).join('\n');
  const guide = b.stageId === 'revision' && b.supervisorNote
    ? `${GUIDE.revision}\nملاحظة المشرف الفني: «${clip(b.supervisorNote, 400)}»`
    : GUIDE[b.stageId] || `نفّذ مرحلة «${stage?.name}».`;
  return [
    `المرحلة الحالية: ${stage?.name}`,
    `المطلوب منك: ${guide}`,
    '',
    `العميل: ${client.name}`,
    `المشروع: ${project.name} (${project.code})`,
    `الخدمة: ${service.name} — المخرج: ${service.deliverable}`,
    `الأولوية: ${priorityById[b.priority]?.name || 'عادية'}`,
    `وصف الطلب: ${clip(b.description, 1200)}`,
    '',
    `معايير القبول:\n${service.acceptance.map((a) => `- ${a}`).join('\n')}`,
    `المراجع المعيارية (مبدئية): ${service.standards.join('، ')}`,
    docs ? `\nالوثائق المتاحة${b.files?.length ? ' (الملفات المرفقة بالصور/PDF مرفقة مع هذه الرسالة لتقرأها)' : ' (أسماء فقط)'}:\n${docs}` : '\nلا توجد وثائق مرفقة.',
    excerpts ? `\nمحتوى الملفات المستوردة (Word/Excel/CAD) — نصوص مستخرجة آلياً قد تكون ناقصة:\n${excerpts}` : '',
    prev ? `\nمخرجات المراحل السابقة:\n${prev}` : '',
  ].join('\n');
}

function modelFor(agent, env) {
  if (agent.model) return agent.model;
  return agent.tier === 'strong' ? env.OPENAI_MODEL_STRONG || 'gpt-4.1' : env.OPENAI_MODEL_FAST || 'gpt-4.1-mini';
}

async function callOpenAI(env, model, messages, schema) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(`${env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model, messages, temperature: 0.3, max_tokens: 900,
        ...(schema ? { response_format: { type: 'json_schema', json_schema: schema } } : {}),
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`OpenAI ${res.status}: ${clip(t.replace(/sk-[A-Za-z0-9_-]+/g, '[key]'), 200)}`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } finally {
    clearTimeout(timer);
  }
}

const IMAGE_MIME = /^data:image\/(png|jpe?g|webp|gif);base64,/i;
const PDF_MIME = /^data:application\/pdf;base64,/i;
const MAX_FILES = 3;
const MAX_FILE_CHARS = 4.2e6; // total base64 characters (about 3 MB of files)

/** Text + the user's images/PDFs as OpenAI content parts. Anything malformed is dropped. */
function withFiles(text, files) {
  if (!Array.isArray(files) || !files.length) return text;
  const parts = [{ type: 'text', text }];
  let chars = 0;
  for (const f of files.slice(0, MAX_FILES)) {
    const data = typeof f?.data === 'string' ? f.data : '';
    if (!data || chars + data.length > MAX_FILE_CHARS) continue;
    if (IMAGE_MIME.test(data)) parts.push({ type: 'image_url', image_url: { url: data } });
    else if (PDF_MIME.test(data)) parts.push({ type: 'file', file: { filename: clip(String(f.name || 'file.pdf'), 80), file_data: data } });
    else continue;
    chars += data.length;
  }
  return parts.length > 1 ? parts : text;
}

/** Voice note -> text (OpenAI transcription). body.audio is a data: URL. */
async function transcribe(body, env) {
  const m = /^data:(audio\/[\w.+-]+)(?:;[^,]*)?;base64,(.+)$/s.exec(String(body.audio || ''));
  if (!m) throw new Error('invalid audio');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > 3 * 1024 * 1024) throw new Error('audio too large');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: m[1] }), clip(String(body.filename || 'voice.webm'), 60));
  form.append('model', env.OPENAI_MODEL_TRANSCRIBE || 'gpt-4o-mini-transcribe');
  form.append('language', 'ar');
  const res = await fetch(`${env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/audio/transcriptions`, {
    method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${clip((await res.text()).replace(/sk-[A-Za-z0-9_-]+/g, '[key]'), 200)}`);
  return { text: String((await res.json()).text || '') };
}

/** body.op = 'step' | 'chat' | 'transcribe'. Returns a JSON-serialisable object or throws. */
export async function handle(body, env) {
  if (body.op === 'transcribe') {
    if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set');
    return transcribe(body, env);
  }
  const agent = agentById[body.agentId];
  if (!agent) throw new Error('unknown agent');
  if (agent.provider !== 'openai') throw new Error(`provider "${agent.provider}" is not configured`);
  if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set');
  const model = modelFor(agent, env);

  if (body.op === 'chat') {
    const text = await callOpenAI(env, model, [
      { role: 'system', content: systemPrompt(agent).replace('أعد JSON فقط وفق المخطط المطلوب.', 'أجب بإيجاز في فقرة أو فقرتين.') + (body.taskNote ? `\nالسياق: ${body.taskNote}` : '') },
      ...(body.history || []).slice(-8).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: clip(m.text, 600) })),
      { role: 'user', content: clip(body.message, 800) },
    ]);
    return { reply: text, model };
  }

  const text = await callOpenAI(env, model, [
    { role: 'system', content: systemPrompt(agent) },
    { role: 'user', content: withFiles(userPrompt(body), body.files) },
  ], SCHEMA);
  const out = JSON.parse(text);
  return { ...out, model };
}
