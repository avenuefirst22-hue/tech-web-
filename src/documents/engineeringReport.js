// ─────────────────────────────────────────────────────────────
// Engineering report generator (Phase 3). Builds a structured, citeable report from
// findings the agents/reviewers produced + the project's document library state.
//
// What it guarantees (and what it refuses to do):
//   • a finding is only "supported" when it cites a document that EXISTS in the store, in the
//     project, whose cited chunk/page exists and whose content was actually read;
//   • unsupported findings are kept but moved to «ملاحظات غير مسنودة» — never presented as evidence;
//   • missing info, conflicting revisions, unreadable pages and incomplete documents are listed
//     from the store's own state — not from model claims;
//   • the report is always marked AI-GENERATED / pending human review; it can only show
//     «معتمد» when a supervisor decision is passed in — the generator never grants approval.
// Pure function over (store, input) → { json, markdown }.
// ─────────────────────────────────────────────────────────────
import { docTypeById, disciplineById } from './types.js';

export const REPORT_STATUS = { pending: 'قيد المراجعة — لم يُعتمد بعد', approved: 'معتمد من المشرف الفني', revision: 'مطلوب تعديل', rejected: 'مرفوض' };

/**
 * @param store DocumentStore
 * @param input {
 *   projectId, projectName?, title, serviceName?, preparedBy: string[] (agent names),
 *   documentIds: string[],               documents reviewed
 *   findings: [{ id?, kind: 'finding'|'observation'|'nonconformity'|'recommendation', text, severity?,
 *                cites: [{ docId, chunkId?, page?, quote? }], explanation?, confidence?, discipline? }],
 *   missingInformation?: string[], methodology?: string,
 *   supervisor?: { decision: 'approved'|'revision'|'rejected', by, at, comment? },
 *   date?
 * }
 */
export function buildEngineeringReport(store, input) {
  const { projectId } = input;
  const docs = input.documentIds.map((id) => store.get(id)).filter(Boolean);
  const unknownDocs = input.documentIds.filter((id) => !store.get(id));
  const wrongProject = docs.filter((d) => d.projectId !== projectId);
  const reviewed = docs.filter((d) => d.projectId === projectId);

  const chunkById = new Map(store.chunks.map((c) => [c.id, c]));
  const supported = []; const unsupported = [];
  (input.findings || []).forEach((f, i) => {
    const id = f.id || `F-${String(i + 1).padStart(3, '0')}`;
    const refs = []; const problems = [];
    for (const c of f.cites || []) {
      const d = store.get(c.docId);
      if (!d) { problems.push(`المرجع «${c.docId}» غير موجود في المكتبة`); continue; }
      if (d.projectId !== projectId) { problems.push(`المرجع «${c.docId}» من مشروع آخر`); continue; }
      if (!input.documentIds.includes(c.docId)) { problems.push(`المرجع «${c.docId}» لم يكن ضمن المستندات المراجَعة`); continue; }
      if (!['ready', 'partial'].includes(d.status)) { problems.push(`المستند «${d.title}» لم يُقرأ محتواه (${d.status})`); continue; }
      let ch = c.chunkId ? chunkById.get(c.chunkId) : null;
      if (c.chunkId && (!ch || ch.docId !== d.id)) { problems.push(`المقطع «${c.chunkId}» غير موجود في «${d.title}»`); continue; }
      if (!ch && c.page != null) ch = store.chunks.find((x) => x.docId === d.id && x.locator.page === c.page);
      if (!ch) { problems.push(`لا مقطع محدد في «${d.title}» يسند الاستنتاج`); continue; }
      if (c.quote && !ch.text.replace(/\s+/g, ' ').includes(String(c.quote).replace(/\s+/g, ' ').trim())) { problems.push(`الاقتباس غير موجود في ${ch.locatorText} من «${d.title}»`); continue; }
      refs.push({ docId: d.id, documentNumber: d.documentNumber, revision: d.revision, title: d.title, locatorText: ch.locatorText, evidence: c.quote || ch.text.slice(0, 300), approvalStatus: d.approvalStatus, ocr: ch.method === 'ocr' });
    }
    const row = { id, kind: f.kind || 'finding', text: f.text, severity: f.severity || 'غير محدد', explanation: f.explanation || null, discipline: f.discipline || null, refs, confidence: f.confidence || null };
    if (refs.length) {
      // confidence can never exceed what the evidence allows
      const weak = refs.some((r) => r.ocr || r.approvalStatus !== 'approved');
      if (weak && row.confidence === 'high') row.confidence = 'medium';
      supported.push({ ...row, limitations: [...(weak ? ['يعتمد على مستند غير معتمد أو مقروء بـOCR'] : [])] });
    } else unsupported.push({ ...row, problems: problems.length ? problems : ['لا مرجع'] });
  });

  const health = store.health(projectId);
  const docIssues = health.issues.filter((i) => reviewed.some((d) => d.id === i.docId));
  const conflicts = health.conflicts.filter((c) => c.docIds.some((id) => reviewed.some((d) => d.id === id)));
  const unreadable = reviewed.flatMap((d) => (d.flags?.unreadablePages || []).map((p) => ({ docId: d.id, title: d.title, page: p })));
  const missing = [...(input.missingInformation || [])];
  reviewed.forEach((d) => { if (!d.documentNumber) missing.push(`رقم المستند غير محدد لـ«${d.title}»`); if (!d.revision) missing.push(`مراجعة المستند غير محددة لـ«${d.title}»`); });
  unreadable.forEach((u) => missing.push(`الصفحة ${u.page} من «${u.title}» غير مقروءة — لم تُراجَع`));
  unknownDocs.forEach((id) => missing.push(`المستند «${id}» المطلوب مراجعته غير موجود في المكتبة`));
  wrongProject.forEach((d) => missing.push(`المستند «${d.id}» ينتمي لمشروع آخر وتم استبعاده`));

  const sup = input.supervisor;
  const status = !sup ? 'pending' : (sup.decision || 'pending');
  const limitations = [
    'هذا التقرير مُنتَج بالذكاء الاصطناعي وليس اعتماداً هندسياً ولا شهادة مطابقة.',
    'لا قيمة أو بُعد أو كمية في التقرير إلا إذا وردت في مرجع مذكور بجانبها.',
    ...(reviewed.some((d) => d.approvalStatus !== 'approved') ? ['بعض المستندات المراجَعة غير معتمدة؛ لا تُعامَل متطلباتها كنهائية.'] : []),
    ...(reviewed.some((d) => d.flags?.injection?.length) ? ['وُجدت في بعض المستندات عبارات تشبه تعليمات موجهة للذكاء الاصطناعي؛ عُوملت كنص بيانات.'] : []),
    ...(unsupported.length ? [`${unsupported.length} استنتاجاً بلا سند مرجعي مؤكد — مفصول في قسم خاص.`] : []),
  ];

  const json = {
    kind: 'engineering-report', generatedAt: input.date || new Date().toISOString(),
    project: { id: projectId, name: input.projectName || null }, title: input.title, service: input.serviceName || null,
    preparedBy: input.preparedBy || [], marking: 'AI-GENERATED — PENDING TECHNICAL REVIEW',
    approval: { status, label: REPORT_STATUS[status] || REPORT_STATUS.pending, by: sup?.by || null, at: sup?.at || null, comment: sup?.comment || null },
    documents: reviewed.map((d) => ({ id: d.id, title: d.title, documentNumber: d.documentNumber, revision: d.revision, type: docTypeById[d.docType]?.name || d.docType, discipline: disciplineById[d.discipline]?.name || d.discipline, approvalStatus: d.approvalStatus, status: d.status, pages: d.pageCount })),
    methodology: input.methodology || 'قراءة المستندات المرفوعة واستخراج النص والجداول، ثم مطابقة كل ملاحظة بمقطع مرجعي محدد.',
    findings: supported.filter((f) => f.kind === 'finding'),
    observations: supported.filter((f) => f.kind === 'observation'),
    nonconformities: supported.filter((f) => f.kind === 'nonconformity'),
    recommendations: supported.filter((f) => f.kind === 'recommendation'),
    unsupported, missingInformation: [...new Set(missing)], conflictingRevisions: conflicts, documentIssues: docIssues, unreadable,
    limitations,
  };
  return { json, markdown: renderEngineeringReport(json) };
}

const conf = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة' };
const list = (a) => (a.length ? a.map((x) => `- ${x}`).join('\n') : '- لا شيء');

function findingMd(f) {
  const refs = f.refs.map((r) => `   - المرجع: ${r.documentNumber || r.title} ${r.revision ? `Rev ${r.revision}` : ''} — ${r.locatorText}${r.ocr ? ' (OCR)' : ''} — الاعتماد: ${r.approvalStatus}\n     > ${String(r.evidence).replace(/\n/g, ' ').slice(0, 220)}`).join('\n');
  return `- **${f.id}** [${f.severity}] ${f.text}\n   - الشرح: ${f.explanation || 'غير مذكور'}\n   - الثقة: ${conf[f.confidence] || 'غير محددة'}${f.limitations?.length ? ` — ${f.limitations.join('؛ ')}` : ''}\n${refs}`;
}

export function renderEngineeringReport(r) {
  const sec = (title, items) => `## ${title}\n${items.length ? items.map(findingMd).join('\n') : '- لا شيء'}`;
  return [
    `# ${r.title}`,
    `> **${r.marking}** — ${r.approval.label}${r.approval.by ? ` (${r.approval.by})` : ''}`,
    '',
    `**المشروع:** ${r.project.name || r.project.id}  \n**الخدمة:** ${r.service || '—'}  \n**أعدّه:** ${r.preparedBy.join('، ') || '—'}  \n**التاريخ:** ${r.generatedAt.slice(0, 10)}`,
    '', '## المستندات المرجعية',
    r.documents.length ? r.documents.map((d) => `- ${d.documentNumber || '(بلا رقم)'} ${d.revision ? `Rev ${d.revision}` : '(بلا مراجعة)'} — ${d.title} — ${d.type}/${d.discipline} — اعتماد: ${d.approvalStatus} — قراءة: ${d.status}`).join('\n') : '- لا شيء',
    '', '## المنهجية', r.methodology,
    '', sec('النتائج (Findings)', r.findings), '', sec('الملاحظات الفنية', r.observations), '', sec('عدم المطابقات', r.nonconformities), '', sec('التوصيات', r.recommendations),
    '', '## ملاحظات غير مسنودة بمرجع',
    r.unsupported.length ? r.unsupported.map((f) => `- **${f.id}** ${f.text}\n   - سبب الاستبعاد من الأدلة: ${f.problems.join('؛ ')}`).join('\n') : '- لا شيء',
    '', '## معلومات ناقصة', list(r.missingInformation),
    '', '## تعارض المراجعات', list(r.conflictingRevisions.map((c) => c.message)),
    '', '## مشكلات في المستندات', list(r.documentIssues.map((i) => i.message)),
    '', '## القيود والحدود', list(r.limitations),
    '', '## حالة اعتماد المشرف الفني', `${r.approval.label}${r.approval.at ? ` — ${r.approval.at}` : ''}${r.approval.comment ? `\n> ${r.approval.comment}` : ''}`,
  ].join('\n');
}
