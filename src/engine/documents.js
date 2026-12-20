// ─────────────────────────────────────────────────────────────
// Document numbering and deliverable (Markdown) assembly.
// Number format:  <PROJECT>-TEC-<PREFIX>-<0001>  +  Rev <A,B,…>
// e.g.  NDA-TEC-DRR-0001 Rev A
// ─────────────────────────────────────────────────────────────
import { brand } from '../config/brand.js';

export const pad4 = (n) => String(n).padStart(4, '0');
export const revLetter = (n) => String.fromCharCode(65 + n); // 0→A, 1→B

export function formatDocNo(projectCode, prefix, seq) {
  return `${projectCode}-TEC-${prefix}-${pad4(seq)}`;
}

const fmtDate = (ts) =>
  new Date(ts).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });

const SOURCE_LABEL = { live: 'نموذج حقيقي', simulated: 'محاكاة', fallback: 'محاكاة بسبب خطأ', blocked: 'لم تُنفَّذ (صلاحية)' };
const DECISION_LABEL = { approve: 'اعتماد', revise: 'طلب تعديل', reject: 'رفض' };

/** Everything that needs a human decision: what agents flagged + what the broker escalated. */
export function humanDecisionsOf(task) {
  const seen = new Set();
  const out = [];
  const add = (text, by, where) => { const k = String(text).trim(); if (k && !seen.has(k)) { seen.add(k); out.push({ text: k, by, where }); } };
  task.stages.forEach((st) => (st.reports || []).forEach((r) => (r.report?.humanDecisions || []).forEach((d) => add(d, r.agentId, st.name))));
  (task.escalations || []).forEach((e) => add(`${e.question} — ${e.reason}`, e.from, 'تصعيد'));
  return out;
}

/**
 * Build the Markdown deliverable from the outputs of each stage.
 * `simulated` = the executor is the simulated one (adds the visible notice).
 * Stage output is labelled by SOURCE, so a live deliverable that contains a
 * simulated fallback stage says so (section 11).
 */
export function buildDeliverable({ task, service, project, client, priority, docNo, rev, simulated, draft, agentsById }) {
  const out = (id) => task.stages.find((s) => s.id === id)?.output || '—';
  const stages = task.stages;
  const anyFallback = stages.some((s) => s.source === 'fallback' || s.source === 'blocked');
  const L = [];
  L.push(`# ${service.deliverable}`);
  L.push('');
  if (simulated) {
    L.push('> ⚠️ **تجريبي · محاكاة (DEMO · SIMULATED)** — هذا المستند ناتج عن محاكاة وبيانات خيالية، وليس للاستخدام الفعلي أو التعاقدي.');
    L.push('');
  } else {
    const ev = task.plan?.evidence;
    L.push(`> 🤖 **مخرج مُولَّد بالذكاء الاصطناعي (LIVE · AI AGENT)** — ${ev === 'content'
      ? 'الوثائق التي اطّلع النموذج على محتواها مُحدَّدة في «الوثائق التي روجعت» داخل التقارير؛ وما عداها بيانات وصفية (أسماء) فقط ولم يُراجَع.'
      : 'اطّلع النموذج على وصف الطلب وأسماء الوثائق فقط (لم يتح له محتوى أي وثيقة)، فالنتائج قوائم فحص ومخاطر محتملة لا مراجعة فعلية.'} يخضع لمراجعة واعتماد المشرف الفني قبل أي استخدام.`);
    L.push('');
    if (anyFallback) {
      L.push('> ⚠ **بعض المراحل في هذا المستند محاكاة** (بسبب خطأ أو صلاحية أو عدم تهيئة مزوّد) — موضّحة في «سجل التنفيذ والمصدر».');
      L.push('');
    }
  }
  if (draft) {
    L.push('> **مسودة بانتظار اعتماد المشرف الفني** — يصدر الرقم النهائي عند الاعتماد.');
    L.push('');
  }
  L.push('| البيان | القيمة |');
  L.push('|---|---|');
  L.push(`| رقم المستند | \`${docNo}\` |`);
  L.push(`| المراجعة | Rev ${rev} |`);
  L.push(`| العميل | ${client.name} |`);
  L.push(`| المشروع | ${project.name} (${project.code}) |`);
  L.push(`| نوع الخدمة | ${service.name} |`);
  L.push(`| الأولوية | ${priority.name} |`);
  L.push(`| رقم المهمة | ${task.id} |`);
  L.push(`| التاريخ | ${fmtDate(Date.now())} |`);
  L.push('');
  L.push('## 1. نطاق العمل');
  L.push(out('scope'));
  L.push('');
  L.push('## 2. الوثائق المرجعية');
  L.push(out('retrieval'));
  L.push('');
  L.push('## 3. نتائج التنفيذ');
  L.push(out('execution'));
  L.push('');
  L.push('## 4. التنسيق بين التخصصات');
  L.push(out('collaboration'));
  L.push('');
  L.push('## 5. المراجعة الفنية والمعالجة');
  L.push(out('review'));
  L.push('');
  L.push(out('revision'));
  L.push('');
  L.push('## 6. فحص الامتثال');
  L.push(out('compliance'));
  L.push('');
  const hd = humanDecisionsOf(task);
  L.push('## 7. قرارات بشرية مطلوبة');
  if (hd.length) hd.forEach((d) => L.push(`- ${d.text} _(${agentsById[d.by]?.short || d.by} — ${d.where})_`));
  else L.push('- لا توجد قرارات مُصعَّدة من الوكلاء. القرار النهائي بالاعتماد للمشرف الفني.');
  L.push('');
  L.push('## 8. معايير القبول');
  service.acceptance.forEach((a) => L.push(`- [ ] ${a}`));
  L.push('> بنود معايير القبول لا تُعتبر مستوفاة إلا بتأكيد المشرف الفني بعد المراجعة.');
  L.push('');
  L.push('## 9. المراجع المعيارية (مبدئية — قابلة للتعديل)');
  service.standards.forEach((s) => L.push(`- ${s}`));
  L.push('');
  L.push('## 10. قرارات المشرف الفني وتعليقاته');
  const decisions = task.decisions || [];
  const comments = task.comments || [];
  if (!decisions.length && !comments.length) L.push('- لا توجد قرارات أو تعليقات مسجلة بعد.');
  decisions.forEach((d) => L.push(`- ${fmtDate(d.ts)} — **${DECISION_LABEL[d.type]}** (Rev ${d.rev})${d.note ? `: «${d.note}»` : ''}`));
  comments.forEach((c) => L.push(`- ${fmtDate(c.ts)} — تعليق: «${c.text}»`));
  L.push('');
  L.push('## 11. سجل التنفيذ والمصدر');
  L.push('| المرحلة | المنفّذ | الحالة | المصدر |');
  L.push('|---|---|---|---|');
  stages.forEach((s) => {
    if (s.id === 'issuance') return;
    const who = s.actorIds.length ? s.actorIds.map((id) => agentsById[id]?.name).join('، ') : brand.supervisor.name;
    const src = s.id === 'supervisor' ? 'قرار بشري' : SOURCE_LABEL[s.source] || (s.status === 'done' ? SOURCE_LABEL.simulated : '—');
    L.push(`| ${s.name} | ${who} | ${s.status === 'done' ? 'مكتمل' : 'قيد الانتظار'} | ${src} |`);
  });
  const u = task.usage;
  if (u && u.calls) {
    L.push('');
    L.push(`_الاستهلاك: ${u.calls} استدعاء — دخل ${u.inputTokens} / خرج ${u.outputTokens} رمزاً${task.apiErrors ? ` — أخطاء API: ${task.apiErrors}` : ''}._`);
  }
  L.push('');
  if (!draft) {
    L.push(`**الاعتماد:** ${brand.supervisor.name} — بتاريخ ${fmtDate(Date.now())}`);
    L.push('');
  }
  L.push(`— ${brand.company} ${brand.product}`);
  return L.join('\n');
}
