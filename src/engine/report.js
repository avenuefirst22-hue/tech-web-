// ─────────────────────────────────────────────────────────────
// Structured technical report — shared by the server (validates what a model
// returned) and the browser (renders it). Pure functions, no I/O.
//
// Every specialist returns the same JSON (REPORT_SCHEMA). From it we derive a
// readable 12-section Markdown report:
//   1 task  2 discipline  3 documents reviewed  4 methodology  5 findings
//   6 observations  7 nonconformities  8 missing information  9 recommendations
//   10 references & evidence  11 confidence & limitations  12 human decisions
//
// Evidence rule: the SERVER builds the document manifest (D1, D2…) from what it
// actually received, and decides itself which documents had readable content.
// A finding only counts as supported if it cites a manifest document whose
// content was available. The model cannot "claim" it reviewed something.
// ─────────────────────────────────────────────────────────────
import { agents } from '../config/agents.js';

export const SEVERITIES = ['high', 'medium', 'low', 'info'];
export const SEVERITY_LABEL = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة', info: 'معلومة' };
export const CONFIDENCE_LABEL = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة' };
export const REQUEST_KINDS = ['info', 'clarification', 'conflict', 'share'];

const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const list = (a, n) => (Array.isArray(a) ? a : []).slice(0, n);
const strings = (a, n, len) => list(a, n).map((x) => clip(x, len)).filter(Boolean);

const evidenceItem = {
  type: 'object', additionalProperties: false, required: ['docId', 'locator'],
  properties: {
    docId: { type: 'string', description: 'معرّف وثيقة من قائمة الوثائق (D1، D2…) فقط' },
    locator: { type: 'string', description: 'الصفحة أو اللوحة أو القسم أو الورقة أو البند؛ أو «غير محدد»' },
  },
};
const evidenceList = { type: 'array', items: evidenceItem };
const textList = { type: 'array', items: { type: 'string' } };

/** JSON schema both providers are asked to follow (all fields required, no extras). */
export const REPORT_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['summary', 'speech', 'methodology', 'findings', 'observations', 'nonconformities', 'missingInformation',
    'recommendations', 'references', 'confidence', 'humanDecisions', 'collaborationRequests'],
  properties: {
    summary: { type: 'string', description: 'سطر واحد يلخص النتيجة' },
    speech: { type: 'string', description: 'جملة قصيرة تظهر كفقاعة كلام' },
    methodology: { type: 'string', description: 'كيف أجريت المراجعة وعلى أي وثائق اعتمدت' },
    findings: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['id', 'severity', 'statement', 'evidence', 'recommendation'],
        properties: {
          id: { type: 'string' }, severity: { type: 'string', enum: SEVERITIES }, statement: { type: 'string' },
          evidence: evidenceList, recommendation: { type: 'string' },
        },
      },
    },
    observations: textList,
    nonconformities: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['statement', 'requirement', 'evidence'],
        properties: { statement: { type: 'string' }, requirement: { type: 'string' }, evidence: evidenceList },
      },
    },
    missingInformation: textList,
    recommendations: textList,
    references: { type: 'array', items: { type: 'string' }, description: 'مراجع معيارية أو تعاقدية وردت نصاً في المعطيات فقط' },
    confidence: {
      type: 'object', additionalProperties: false, required: ['level', 'limitations'],
      properties: { level: { type: 'string', enum: ['low', 'medium', 'high'] }, limitations: textList },
    },
    humanDecisions: textList,
    collaborationRequests: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['to', 'kind', 'question', 'reason'],
        properties: {
          to: { type: 'string', description: 'معرّف الوكيل المطلوب منه (من قائمة المشاركين)' },
          kind: { type: 'string', enum: REQUEST_KINDS }, question: { type: 'string' }, reason: { type: 'string' },
        },
      },
    },
  },
};

/** Schema for an agent-to-agent answer. */
export const ANSWER_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['answer', 'resolved', 'followUpQuestion', 'speech'],
  properties: {
    answer: { type: 'string' },
    resolved: { type: 'boolean', description: 'هل أجبت بما يكفي لإغلاق الطلب دون تدخل بشري؟' },
    followUpQuestion: { type: 'string', description: 'سؤال متابعة واحد محدد، أو نص فارغ' },
    speech: { type: 'string' },
  },
};

/**
 * Document manifest from what the server actually received.
 * contentAvailable is TRUE only when the file bytes or extracted text came with the request.
 */
export function buildManifest({ documents = [], files = [], excerpts = [] } = {}) {
  const readable = new Map();
  list(files, 10).forEach((f) => f?.name && readable.set(String(f.name), 'file'));
  list(excerpts, 10).forEach((e) => e?.name && readable.set(String(e.name), 'excerpt'));
  const items = [];
  const seen = new Set();
  const push = (title, meta = {}) => {
    if (!title || seen.has(title)) return;
    seen.add(title);
    items.push({
      id: `D${items.length + 1}`, title: clip(title, 120), code: meta.code || '', type: meta.type || '',
      contentAvailable: readable.has(title), contentKind: readable.get(title) || null,
    });
  };
  list(documents, 40).forEach((d) => push(String(d?.title || d?.code || ''), d || {}));
  readable.forEach((_, name) => push(name));
  return items;
}

/** Validate + clean a model's report against the manifest. Never throws. */
export function normalizeReport(raw, { manifest = [], selfId = null, knownAgentIds = agents.map((a) => a.id) } = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const byId = Object.fromEntries(manifest.map((m) => [m.id, m]));
  let droppedEvidence = 0;
  const evid = (l) => list(l, 6).map((e) => ({ docId: clip(e?.docId, 12), locator: clip(e?.locator, 120) || 'غير محدد' }))
    .filter((e) => { const ok = !!byId[e.docId]; if (!ok) droppedEvidence++; return ok; })
    .map((e) => ({ ...e, title: byId[e.docId].title, contentAvailable: byId[e.docId].contentAvailable }));

  const findings = list(r.findings, 12).map((f, i) => {
    const evidence = evid(f?.evidence);
    return {
      id: clip(f?.id, 16) || `F-${i + 1}`,
      severity: SEVERITIES.includes(f?.severity) ? f.severity : 'info',
      statement: clip(f?.statement, 600), recommendation: clip(f?.recommendation, 400),
      evidence, supported: evidence.some((e) => e.contentAvailable),
    };
  }).filter((f) => f.statement);

  const nonconformities = list(r.nonconformities, 10).map((n) => {
    const evidence = evid(n?.evidence);
    return { statement: clip(n?.statement, 500), requirement: clip(n?.requirement, 300), evidence, supported: evidence.some((e) => e.contentAvailable) };
  }).filter((n) => n.statement);

  const readableDocs = manifest.filter((m) => m.contentAvailable).length;
  const limitations = strings(r.confidence?.limitations, 6, 300);
  let level = ['low', 'medium', 'high'].includes(r.confidence?.level) ? r.confidence.level : 'low';
  if (!readableDocs) {
    level = 'low';
    limitations.unshift('لم يُتَح للنموذج محتوى أي وثيقة (أسماء وبيانات وصفية فقط): النتائج قوائم فحص وليست مراجعة فعلية.');
  }
  if (droppedEvidence) limitations.push(`أُسقط ${droppedEvidence} دليل أشار إلى وثيقة غير موجودة في قائمة الوثائق.`);

  const known = new Set(knownAgentIds);
  const collaborationRequests = list(r.collaborationRequests, 3).map((q) => ({
    from: selfId, to: clip(q?.to, 24), kind: REQUEST_KINDS.includes(q?.kind) ? q.kind : 'info',
    question: clip(q?.question, 400), reason: clip(q?.reason, 200),
  })).filter((q) => q.question && known.has(q.to) && q.to !== selfId);

  return {
    summary: clip(r.summary, 200) || 'اكتمل التقرير',
    speech: clip(r.speech, 90),
    methodology: clip(r.methodology, 700),
    findings,
    observations: strings(r.observations, 10, 400),
    nonconformities,
    missingInformation: strings(r.missingInformation, 12, 300),
    recommendations: strings(r.recommendations, 10, 400),
    references: strings(r.references, 10, 300),
    confidence: { level, limitations },
    humanDecisions: strings(r.humanDecisions, 8, 300),
    collaborationRequests,
    documentsReviewed: manifest.map((m) => ({ id: m.id, title: m.title, code: m.code, type: m.type, contentAvailable: m.contentAvailable })),
  };
}

const bullets = (l) => l.map((x) => `- ${x}`);
const evText = (e) => `${e.docId} «${e.title}» — ${e.locator}`;

/**
 * Readable Markdown from a normalized report.
 * compact: for embedding in the deliverable (drops sections 1–2, which the
 * deliverable header already carries, and any empty section).
 */
export function renderReport(rep, { compact = false, taskLabel = '', discipline = '', h = compact ? '####' : '###' } = {}) {
  const L = [];
  const sec = (n, title, body) => { if (body && body.length) { L.push(`${h} ${n}. ${title}`, ...body, ''); } };

  if (!compact) {
    sec(1, 'تعريف المهمة', [taskLabel || '—']);
    sec(2, 'التخصص المكلَّف', [discipline || '—']);
  }
  sec(3, 'الوثائق التي روجعت', rep.documentsReviewed.length
    ? rep.documentsReviewed.map((d) => `- ${d.id} «${d.title}»${d.code ? ` (${d.code})` : ''} — ${d.contentAvailable ? '**روجعت بمحتواها**' : 'بيانات وصفية فقط (لم يُراجَع محتواها)'}`)
    : ['لا توجد وثائق.']);
  sec(4, 'منهجية المراجعة', rep.methodology ? [rep.methodology] : []);
  sec(5, 'النتائج', rep.findings.map((f) =>
    `- **${f.id}** [${SEVERITY_LABEL[f.severity]}] ${f.statement}` +
    (f.recommendation ? ` — _الإجراء:_ ${f.recommendation}` : '') +
    (f.evidence.length ? `\n  - الدليل: ${f.evidence.map(evText).join('؛ ')}` : '') +
    (!f.supported && f.severity !== 'info' ? '\n  - ⚠ غير مدعومة بدليل من محتوى وثيقة — تُعامل كنقطة تحقق لا كنتيجة.' : '')));
  sec(6, 'الملاحظات', bullets(rep.observations));
  sec(7, 'عدم المطابقات', rep.nonconformities.map((n) =>
    `- ${n.statement}${n.requirement ? ` — _المتطلب:_ ${n.requirement}` : ''}` +
    (n.evidence.length ? `\n  - الدليل: ${n.evidence.map(evText).join('؛ ')}` : '') +
    (!n.supported ? '\n  - ⚠ غير مدعومة بدليل من محتوى وثيقة.' : '')));
  sec(8, 'المعلومات الناقصة', bullets(rep.missingInformation));
  sec(9, 'التوصيات', bullets(rep.recommendations));
  const refs = [...rep.references];
  const cited = new Set();
  rep.findings.concat(rep.nonconformities).forEach((x) => x.evidence.forEach((e) => cited.add(evText(e))));
  sec(10, 'المراجع والأدلة', [...bullets(refs), ...bullets([...cited].map((c) => `دليل مُستشهَد به: ${c}`))].concat(
    !refs.length && !cited.size ? ['لا توجد مراجع أو أدلة مُستشهَد بها.'] : []));
  sec(11, 'الثقة والقيود', [`- مستوى الثقة: **${CONFIDENCE_LABEL[rep.confidence.level]}**`, ...bullets(rep.confidence.limitations)]);
  sec(12, 'قرارات بشرية مطلوبة', bullets(rep.humanDecisions));
  return L.join('\n').trim();
}
