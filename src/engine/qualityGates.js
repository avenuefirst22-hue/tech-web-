// ─────────────────────────────────────────────────────────────
// Quality gates run BEFORE a deliverable reaches the supervisor (Phase 4 §7).
// Pure: evaluateGates(ctx) → { gates[], critical[], passed, checklist(markdown) }.
// A gate is 'pass' | 'warn' | 'fail' | 'na'. A critical failure never silently passes:
// it is listed on the checklist the supervisor sees and (for input gates) blocks the task.
//   ctx = {
//     task, service,
//     reports:  Phase-2 normalized reports of the task [{ agentId, report }],
//     calcs:    calculation records attached to the task (src/calc),
//     health:   DocumentStore.health(projectId) | null  (conflicting revisions, unreadable docs…)
//     libraryDocs: DocumentStore docs of the project that exist (to confirm references)
//   }
// ─────────────────────────────────────────────────────────────
import { reproduce } from '../calc/registry.js';

const g = (id, label, status, detail = '', critical = false) => ({ id, label, status, detail, critical });

export function evaluateGates({ task, service, reports = [], calcs = [], health = null }) {
  const gates = [];
  const req = task?.request || {};
  const provided = (req.documents?.length || 0) + (req.attachments?.length || 0);

  // 1. required inputs present
  const missing = [...(task?.plan?.missingInformation || [])];
  if (!provided) gates.push(g('inputs', 'المدخلات المطلوبة موجودة', 'fail', `لا مستندات مرفقة للمهمة. المطلوب: ${(service?.requiredInputs || []).join('، ') || 'غير محدد'}`, true));
  else if (missing.length) gates.push(g('inputs', 'المدخلات المطلوبة موجودة', 'warn', `نواقص مرصودة: ${missing.slice(0, 4).join(' | ')}`));
  else gates.push(g('inputs', 'المدخلات المطلوبة موجودة', 'pass', `${provided} مستند/مرفق`));

  // 2. referenced documents exist — every evidence item must point at a manifest document
  const allFindings = reports.flatMap((r) => [...(r.report?.findings || []), ...(r.report?.nonconformities || [])]);
  const dropped = reports.reduce((n, r) => n + ((r.report?.confidence?.limitations || []).filter((l) => /أُسقط \d+ دليل/.test(l)).length), 0);
  gates.push(dropped ? g('refs-exist', 'المستندات المرجعية موجودة', 'warn', `${dropped} تقرير أسقط أدلة تشير إلى مستندات غير موجودة`) : g('refs-exist', 'المستندات المرجعية موجودة', 'pass'));

  // 3+4. calculations reproducible, units/assumptions recorded
  const badCalcs = calcs.filter((c) => c.status !== 'ok');
  const notRepro = calcs.filter((c) => c.status === 'ok' && !reproduce(c).ok);
  const noAssume = calcs.filter((c) => c.status === 'ok' && !(c.assumptions || []).length && !(c.formula));
  if (!calcs.length) gates.push(g('calc-repro', 'الحسابات قابلة لإعادة الإنتاج', 'na', 'لا حسابات في هذه المهمة'));
  else if (badCalcs.length || notRepro.length) gates.push(g('calc-repro', 'الحسابات قابلة لإعادة الإنتاج', 'fail', `${badCalcs.length} حساب غير صالح، ${notRepro.length} لا يعيد إنتاج نتيجته`, true));
  else gates.push(g('calc-repro', 'الحسابات قابلة لإعادة الإنتاج', 'pass', `${calcs.length} حساب أُعيد إنتاجه`));
  gates.push(!calcs.length ? g('units-assumptions', 'الوحدات والافتراضات مسجَّلة', 'na') : noAssume.length ? g('units-assumptions', 'الوحدات والافتراضات مسجَّلة', 'warn', `${noAssume.length} حساب بلا افتراضات/صيغة`) : g('units-assumptions', 'الوحدات والافتراضات مسجَّلة', 'pass'));

  // 5. conclusions have supporting evidence
  const serious = allFindings.filter((f) => f.severity && f.severity !== 'info');
  const unsupported = [...serious, ...allFindings.filter((f) => !f.severity)].filter((f) => f.supported === false || !(f.evidence || []).length);
  gates.push(!allFindings.length ? g('evidence', 'الاستنتاجات مسنودة بأدلة', 'warn', 'لا نتائج مهيكلة في التقارير')
    : unsupported.length ? g('evidence', 'الاستنتاجات مسنودة بأدلة', 'warn', `${unsupported.length} من ${allFindings.length} نتيجة بلا دليل من محتوى وثيقة — تُقرأ كنقاط تحقق`)
      : g('evidence', 'الاستنتاجات مسنودة بأدلة', 'pass', `${allFindings.length} نتيجة`));

  // 6. conflicting document revisions
  if (health) gates.push(health.conflicts.length ? g('revisions', 'لا تعارض في مراجعات المستندات', 'fail', health.conflicts.slice(0, 3).map((c) => c.message).join(' | '), health.conflicts.some((c) => c.severity === 'error')) : g('revisions', 'لا تعارض في مراجعات المستندات', 'pass'));
  else gates.push(g('revisions', 'لا تعارض في مراجعات المستندات', 'na', 'لا مكتبة وثائق مرتبطة'));

  // 7. unsupported claims (statements the executor flagged as unsupported) — same signal, reported separately for the checklist
  const unreadable = health ? health.issues.filter((i) => ['needs-ocr', 'failed', 'needs-external-parser', 'unsupported'].includes(i.code)) : [];
  gates.push(unreadable.length ? g('readable', 'المستندات مقروءة بالكامل', 'warn', `${unreadable.length} مستند غير مقروء/جزئي: ${unreadable.slice(0, 2).map((i) => i.message).join(' | ')}`) : g('readable', 'المستندات مقروءة بالكامل', health ? 'pass' : 'na'));

  // 8. limitations disclosed
  const withLimits = reports.filter((r) => (r.report?.confidence?.limitations || []).length || r.report?.confidence?.level).length;
  gates.push(!reports.length ? g('limitations', 'القيود معلَنة', 'warn', 'لا تقارير مهيكلة') : withLimits === reports.length ? g('limitations', 'القيود معلَنة', 'pass') : g('limitations', 'القيود معلَنة', 'warn', 'بعض التقارير بلا مستوى ثقة/قيود'));

  // 9. nothing here is a certified approval
  gates.push(g('no-certification', 'لا اعتماد ذاتي ولا شهادات', 'pass', 'كل المخرجات «AI-GENERATED — PENDING TECHNICAL REVIEW» حتى قرار المشرف'));

  const critical = gates.filter((x) => x.critical && x.status === 'fail');
  const checklist = ['## قائمة فحص الجودة قبل الاعتماد', ...gates.map((x) => `- ${{ pass: '✅', warn: '⚠', fail: '❌', na: '—' }[x.status]} **${x.label}**${x.detail ? ` — ${x.detail}` : ''}`)].join('\n');
  return { gates, critical, passed: critical.length === 0 && !gates.some((x) => x.status === 'fail'), checklist };
}

/** Input-gate only (used right after intake to BLOCK a task that cannot start). */
export function inputBlocker({ task, service }) {
  const r = evaluateGates({ task, service });
  const bad = r.gates.find((x) => x.id === 'inputs' && x.status === 'fail');
  return bad ? { missing: service?.requiredInputs || [], reason: bad.detail } : null;
}
