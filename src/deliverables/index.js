// ─────────────────────────────────────────────────────────────
// Deliverable generation (Phase 4). Pure functions → files/strings; the UI only downloads them.
//
//   Excel : BOQ, quantity takeoff, compliance matrix, cost report, schedule  (real .xlsx, typed cells, formulas + cached values)
//   PDF   : a print-ready, branded, RTL A4 HTML page. The user saves it as PDF with the browser's
//           print dialog. NO server-side PDF file is produced yet (Arabic shaping needs an embedded
//           font + shaping engine — listed as not implemented).
//   RFI   : Markdown / printable HTML.
//
// Every deliverable carries the same header block (brand, project, number, revision, date, prepared by,
// reviewed by, approval status, scope, sources, assumptions, exclusions, limitations, required actions)
// and is marked "AI-GENERATED — PENDING TECHNICAL REVIEW" until a supervisor decision is passed in.
// This module never grants approval: status is whatever the caller passes, default 'pending'.
// ─────────────────────────────────────────────────────────────
import { brand } from '../config/brand.js';
import { buildWorkbook } from './workbook.js';
import { boqTotal, scheduleForwardPass } from '../calc/modules.js';
import { execute } from '../calc/registry.js';

export const MARKING = 'AI-GENERATED — PENDING TECHNICAL REVIEW';
export const APPROVAL_LABEL = { pending: 'قيد المراجعة الفنية — غير معتمد', approved: 'معتمد من المشرف الفني', revision: 'مطلوب تعديل', rejected: 'مرفوض' };
export const COMPLIANCE = { C: 'Compliant', CC: 'Compliant with Comments', NC: 'Not Compliant', II: 'Insufficient Information' };
export const COMPLIANCE_AR = { Compliant: 'مطابق', 'Compliant with Comments': 'مطابق بملاحظات', 'Not Compliant': 'غير مطابق', 'Insufficient Information': 'معلومات غير كافية' };

/** Document numbering uses the existing scheme: <PROJECT>-TEC-<PREFIX>-<0001> + Rev <A…> (src/engine/documents.js). */
export function header(m) {
  const status = m.approval?.status || 'pending';
  const pending = status !== 'approved';
  return {
    brand: brand.company, marking: pending ? MARKING : null,
    rows: [
      ['الشركة', brand.company], ['المشروع', `${m.projectName || '—'} (${m.projectCode || '—'})`], ['عنوان المستند', m.title],
      ['رقم المستند', `${m.docNo || '(يصدر عند الاعتماد)'}`], ['المراجعة', m.rev ? `Rev ${m.rev}` : '—'], ['تاريخ الإصدار', m.issueDate || (m.docNo && status === 'approved' ? new Date().toISOString().slice(0, 10) : 'غير مُصدَر بعد')],
      ['أعدّه (وكيل)', (m.preparedBy || []).join('، ') || '—'], ['راجعه', m.reviewedBy || 'لم يُراجَع بعد'],
      ['حالة الاعتماد', APPROVAL_LABEL[status] || APPROVAL_LABEL.pending],
      ['نطاق العمل', m.scope || '—'],
    ],
    lists: [
      ['المراجع المصدرية', m.sources || []], ['الافتراضات', m.assumptions || []], ['الاستبعادات', m.exclusions || []],
      ['القيود والحدود', [...(m.limitations || []), 'مُنتَج بالذكاء الاصطناعي؛ ليس اعتماداً هندسياً ولا شهادة مطابقة.']], ['الإجراءات المطلوبة', m.requiredActions || []],
    ],
  };
}

const headRows = (m) => { const h = header(m); return [[{ b: h.brand }, { b: h.marking || 'معتمد' }], ...h.rows.map(([k, v]) => [k, v]), []]; };
const listRows = (m) => header(m).lists.flatMap(([t, l]) => [[{ b: t }], ...(l.length ? l.map((x) => [x]) : [['—']]), []]);

// ── Excel: BOQ ───────────────────────────────────────────────
/** items: [{ ref, description, unit, quantity, rate, source? }] — quantities/rates come FROM documents; nothing is invented. */
export async function boqWorkbook(m, { items, currency }) {
  const calc = boqTotal(items.map((i) => ({ ref: i.ref, quantity: i.quantity, rate: i.rate })), { currency, assumptions: m.assumptions });
  const lines = items.map((it, i) => {
    const line = calc.lines?.[i];
    const r = 2 + i + 1;
    return [it.ref, it.description, it.unit, it.quantity, it.rate, line?.status === 'ok' ? { f: `D${r}*E${r}`, v: line.output } : 'غير صالح', it.source || '—'];
  });
  const total = calc.status === 'ok' ? { f: `SUM(F3:F${2 + items.length})`, v: calc.output } : 'غير محسوب — راجع «الحسابات»';
  return buildWorkbook([
    { name: 'الغلاف', rows: [...headRows(m), ...listRows(m)], widths: [26, 70] },
    { name: 'BOQ', rows: [[{ b: `العملة: ${currency || 'غير محددة في المستند المصدر'}` }], ['الرقم', 'الوصف', 'الوحدة', 'الكمية', 'سعر الوحدة', 'المبلغ', 'المصدر'].map((x) => ({ b: x })), ...lines, ['', '', '', '', { b: 'الإجمالي' }, total, '']], widths: [10, 46, 10, 12, 14, 16, 34] },
    calcSheet('الحسابات', calc.lines || [], calc),
  ]);
}

function calcSheet(name, records, summary) {
  return {
    name, widths: [12, 30, 36, 40, 14, 14, 18],
    rows: [['المرجع', 'الوحدة الحسابية', 'الصيغة', 'المدخلات', 'النتيجة', 'الحالة', 'التحقق'].map((x) => ({ b: x })),
      ...records.map((r) => [r.ref ?? '', `${r.id} v${r.version}`, r.formula, JSON.stringify(r.inputs), r.output ?? '—', r.status, r.verification?.status || 'unverified']),
      ...(summary?.errors?.length ? [[], [{ b: 'أخطاء/نواقص' }], ...summary.errors.map((e) => [e.line ?? '', e.message])] : [])],
  };
}

// ── Excel: quantity takeoff ──────────────────────────────────
/** rows: [{ item, unit, a, b, c?, source }] computed with registry modules; incomplete rows are listed under "النواقص", not computed. */
export async function takeoffWorkbook(m, { rows }) {
  const done = []; const missing = [];
  rows.forEach((r) => {
    const rec = execute(r.module, r.inputs);
    if (rec.status === 'ok') done.push([r.item, r.module, rec.formula, JSON.stringify(rec.inputs), rec.output, rec.outputUnit, r.source || '—']);
    else missing.push([r.item, rec.errors.map((e) => e.message).join(' | '), r.source || '—']);
  });
  return buildWorkbook([
    { name: 'الغلاف', rows: [...headRows(m), ...listRows(m)], widths: [26, 70] },
    { name: 'الحصر', rows: [['البند', 'الوحدة الحسابية', 'الصيغة', 'المدخلات', 'الناتج', 'الوحدة', 'المصدر'].map((x) => ({ b: x })), ...done], widths: [30, 22, 28, 40, 14, 10, 32] },
    { name: 'النواقص', rows: [['البند', 'ما ينقص', 'المصدر'].map((x) => ({ b: x })), ...(missing.length ? missing : [['—', 'لا نواقص', '']])], widths: [30, 70, 32] },
  ]);
}

// ── compliance matrix (material submittal etc.) ──────────────
/**
 * rows: [{ requirement, specRef, provided, evidenceRef, status?, comment? }]
 * Rule: «Compliant» / «Compliant with Comments» require BOTH a provided value and an evidence reference;
 * otherwise the row is downgraded to «Insufficient Information» (and says why). Nothing is assumed compliant.
 */
export function complianceRows(rows) {
  return rows.map((r) => {
    const hasValue = r.provided !== undefined && r.provided !== null && String(r.provided).trim() !== '';
    const hasEvidence = !!(r.evidenceRef && String(r.evidenceRef).trim());
    let status = Object.values(COMPLIANCE).includes(r.status) ? r.status : COMPLIANCE.II;
    const notes = [];
    if ((status === COMPLIANCE.C || status === COMPLIANCE.CC) && !(hasValue && hasEvidence)) { status = COMPLIANCE.II; notes.push('خُفِّضت الحالة: لا قيمة مقدَّمة و/أو لا مرجع دليل'); }
    if (!hasValue && status !== COMPLIANCE.II) { status = COMPLIANCE.II; notes.push('لا قيمة مقدَّمة'); }
    return { ...r, status, ar: COMPLIANCE_AR[status], note: [r.comment, ...notes].filter(Boolean).join(' — ') };
  });
}
export const complianceSummary = (rows) => {
  const c = complianceRows(rows); const n = (s) => c.filter((r) => r.status === s).length;
  // overall recommendation is conservative: any Not Compliant → Not Compliant; any Insufficient → Insufficient; else comments/compliant
  const overall = n(COMPLIANCE.NC) ? COMPLIANCE.NC : n(COMPLIANCE.II) ? COMPLIANCE.II : n(COMPLIANCE.CC) ? COMPLIANCE.CC : c.length ? COMPLIANCE.C : COMPLIANCE.II;
  return { overall, overallAr: COMPLIANCE_AR[overall], counts: Object.fromEntries(Object.values(COMPLIANCE).map((s) => [s, n(s)])), rows: c };
};
export async function complianceWorkbook(m, { rows }) {
  const s = complianceSummary(rows);
  return buildWorkbook([
    { name: 'الغلاف', rows: [...headRows(m), [{ b: 'التوصية العامة (للمشرف)' }, `${s.overallAr} (${s.overall})`], [], ...listRows(m)], widths: [26, 70] },
    { name: 'مصفوفة المطابقة', rows: [['المتطلب', 'مرجع المواصفة', 'المقدَّم', 'مرجع الدليل', 'الحالة', 'ملاحظات'].map((x) => ({ b: x })), ...s.rows.map((r) => [r.requirement, r.specRef || '—', r.provided ?? '—', r.evidenceRef || '—', `${r.ar} (${r.status})`, r.note])], widths: [40, 22, 24, 28, 30, 50] },
  ]);
}

// ── Excel: cost report & schedule export ─────────────────────
/** lines: [{ ref, description, baseline, actual }] — percentages computed by the registry; baseline 0 is reported, not divided. */
export async function costWorkbook(m, { lines, currency }) {
  const recs = lines.map((l) => ({ l, pct: execute('cost.percentage-variance', { baseline: { value: l.baseline, unit: 'currency' }, actual: { value: l.actual, unit: 'currency' } }), amt: execute('cost.variance-amount', { baseline: { value: l.baseline, unit: 'currency' }, actual: { value: l.actual, unit: 'currency' } }) }));
  const tb = lines.reduce((s, l) => s + (Number(l.baseline) || 0), 0); const ta = lines.reduce((s, l) => s + (Number(l.actual) || 0), 0);
  return buildWorkbook([
    { name: 'الغلاف', rows: [...headRows(m), [{ b: 'العملة' }, currency || 'غير محددة في المصدر — لا تُفترض'], [], ...listRows(m)], widths: [26, 70] },
    { name: 'الانحراف', rows: [['الرقم', 'الوصف', 'الأساس', 'الفعلي', 'الانحراف', 'الانحراف %'].map((x) => ({ b: x })),
      ...recs.map(({ l, pct, amt }, i) => [l.ref, l.description, l.baseline, l.actual, amt.status === 'ok' ? { f: `D${i + 3}-C${i + 3}`, v: amt.output } : '—', pct.status === 'ok' ? pct.output : 'غير معرَّف (الأساس = 0 أو مدخل ناقص)']),
      ['', { b: 'الإجمالي' }, tb, ta, ta - tb, '']], widths: [10, 40, 16, 16, 16, 22] },
  ]);
}
export async function scheduleWorkbook(m, { activities }) {
  const r = scheduleForwardPass(activities);
  return buildWorkbook([
    { name: 'الغلاف', rows: [...headRows(m), [{ b: 'مدة المشروع (أيام)' }, r.status === 'ok' ? r.output : 'غير محسوبة'], [{ b: 'المسار الأطول' }, (r.longestPath || []).join(' ← ') || '—'], [], ...listRows(m)], widths: [26, 70] },
    { name: 'البرنامج', rows: [['المعرّف', 'المدة (يوم)', 'السوابق', 'البدء المبكر', 'الانتهاء المبكر'].map((x) => ({ b: x })), ...(r.status === 'ok' ? activities.map((a) => [a.id, a.duration, (a.predecessors || []).join('، '), r.schedule[a.id].ES, r.schedule[a.id].EF]) : [])], widths: [14, 12, 24, 14, 16] },
    { name: 'نواقص', rows: [[{ b: 'أخطاء/نواقص' }], ...(r.errors?.length ? r.errors.map((e) => [e.message]) : [['لا نواقص']])], widths: [90] },
  ]);
}

// ── printable "PDF" (HTML → browser print → PDF) ─────────────
const h = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** sections: [{ title, html?: string(already safe), items?: string[], table?: string[][] }] */
export function printableHtml(m, sections) {
  const hd = header(m);
  const body = sections.map((s) => `<section><h2>${h(s.title)}</h2>${s.items ? `<ul>${s.items.map((x) => `<li>${h(x)}</li>`).join('') || '<li>—</li>'}</ul>` : ''}${s.table ? `<table>${s.table.map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${h(c)}</th>` : `<td>${h(c)}</td>`)).join('')}</tr>`).join('')}</table>` : ''}${s.html || ''}</section>`).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${h(m.title)}</title><style>
@page{size:A4;margin:16mm 14mm}
*{box-sizing:border-box}body{font-family:'Cairo','Segoe UI',Tahoma,sans-serif;color:#0b1b33;line-height:1.7;font-size:12px}
header.top{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid ${brand.colors.gold};padding-bottom:8px;margin-bottom:10px}
header.top b{font-size:18px;color:${brand.colors.navy2 || '#0b1b33'}}
.mark{border:2px solid #b3261e;color:#b3261e;padding:4px 10px;font-weight:700;font-size:11px;letter-spacing:.4px;direction:ltr}
.ok{border-color:#1b7f4b;color:#1b7f4b}
table{width:100%;border-collapse:collapse;margin:6px 0}th,td{border:1px solid #9aa8bd;padding:4px 7px;text-align:start;vertical-align:top}th{background:#0b1b33;color:#fff}
.meta td:first-child{width:28%;background:#eef2f8;font-weight:600}
h1{font-size:20px;margin:6px 0}h2{font-size:14px;margin:14px 0 4px;color:#0b1b33;border-inline-start:4px solid ${brand.colors.gold};padding-inline-start:8px}
section{break-inside:avoid-page}footer{margin-top:18px;border-top:1px solid #9aa8bd;padding-top:6px;font-size:10px;color:#4b5a70}
</style></head><body>
<header class="top"><div><b>${h(hd.brand)}</b><div>المكتب الفني الذكي</div></div><div class="mark ${hd.marking ? '' : 'ok'}">${hd.marking || h(APPROVAL_LABEL.approved)}</div></header>
<h1>${h(m.title)}</h1>
<table class="meta">${hd.rows.map(([k, v]) => `<tr><td>${h(k)}</td><td>${h(v)}</td></tr>`).join('')}</table>
${body}
${hd.lists.map(([t, l]) => `<section><h2>${h(t)}</h2><ul>${(l.length ? l : ['—']).map((x) => `<li>${h(x)}</li>`).join('')}</ul></section>`).join('')}
<footer>${hd.marking ? `${hd.marking} · ` : ''}${h(m.docNo || '')} ${m.rev ? `Rev ${h(m.rev)}` : ''} · هذا المستند لا يُعدّ اعتماداً هندسياً قبل قرار المشرف الفني.</footer>
</body></html>`;
}

/** RFI document. Only references that were actually provided are listed; empty reference list is stated, not padded. */
export function rfiSections({ question, issue, references = [], attachments = [], proposedResponse = null, discipline = '' }) {
  return [
    { title: 'نص الاستيضاح', items: [question || '—'] },
    { title: 'المسألة المحددة', items: [issue || 'لم تُحدَّد بعد — مطلوب إدخال بشري'] },
    { title: 'التخصص المعني', items: [discipline || '—'] },
    { title: 'المراجع (مستند / موضع)', table: [['المستند', 'الرقم / المراجعة', 'الموضع'], ...(references.length ? references.map((r) => [r.title, `${r.documentNumber || '—'} ${r.revision ? `Rev ${r.revision}` : ''}`, r.locator || '—']) : [['لا مراجع مؤكدة', '—', '—']])] },
    { title: 'المرفقات', items: attachments },
    ...(proposedResponse ? [{ title: 'اقتراح الرد (مسودة بشرية/آلية — غير ملزم)', items: [proposedResponse] }] : []),
  ];
}
