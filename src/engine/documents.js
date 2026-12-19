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

/**
 * Build the Markdown deliverable from the outputs of each stage.
 * `executorSimulated` adds the visible "simulated" notice.
 */
export function buildDeliverable({ task, service, project, client, priority, docNo, rev, simulated, draft, agentsById }) {
  const out = (id) => task.stages.find((s) => s.id === id)?.output || '—';
  const L = [];
  L.push(`# ${service.deliverable}`);
  L.push('');
  if (simulated) {
    L.push('> ⚠️ **تجريبي · محاكاة (DEMO · SIMULATED)** — هذا المستند ناتج عن محاكاة وبيانات خيالية، وليس للاستخدام الفعلي أو التعاقدي.');
    L.push('');
  }
  if (!simulated) {
    L.push('> 🤖 **مخرج مُولَّد بالذكاء الاصطناعي** — اطّلع النموذج على وصف الطلب وأسماء الوثائق فقط، ويخضع لمراجعة واعتماد المشرف الفني قبل أي استخدام.');
    L.push('');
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
  L.push('## 7. معايير القبول');
  service.acceptance.forEach((a) => L.push(`- [x] ${a}`));
  L.push('');
  L.push('## 8. المراجع المعيارية (مبدئية — قابلة للتعديل)');
  service.standards.forEach((s) => L.push(`- ${s}`));
  L.push('');
  L.push('## 9. سجل الاعتماد');
  L.push('| المرحلة | المنفّذ | الحالة |');
  L.push('|---|---|---|');
  task.stages.forEach((s) => {
    if (s.id === 'issuance') return;
    const who = s.actorIds.length ? s.actorIds.map((id) => agentsById[id]?.name).join('، ') : brand.supervisor.name;
    L.push(`| ${s.name} | ${who} | ${s.status === 'done' ? 'مكتمل' : 'قيد الانتظار'} |`);
  });
  L.push('');
  if (!draft) {
    L.push(`**الاعتماد:** ${brand.supervisor.name} — بتاريخ ${fmtDate(Date.now())}`);
    L.push('');
  }
  L.push(`— ${brand.company} ${brand.product}`);
  return L.join('\n');
}
