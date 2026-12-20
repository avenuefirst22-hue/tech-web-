// Phase 4 deliverables — Excel (real .xlsx read back with the Phase-3 reader), compliance rules, printable PDF, RFI.
// FICTIONAL test data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { processXlsx } from '../src/documents/processors/xlsx.js';
import {
  MARKING, header, boqWorkbook, takeoffWorkbook, complianceRows, complianceSummary, complianceWorkbook,
  costWorkbook, scheduleWorkbook, printableHtml, rfiSections, COMPLIANCE,
} from '../src/deliverables/index.js';

const meta = (over = {}) => ({
  title: '[اختبار] جدول كميات', projectName: 'مشروع اختبار خيالي', projectCode: 'TST', docNo: 'TST-TEC-BOQ-0001', rev: 'A',
  preparedBy: ['المهندس الكمّي (QS)'], scope: 'نطاق اختباري', sources: ['D1 — مخطط خيالي'], assumptions: ['كميات من المصدر فقط'],
  exclusions: ['أعمال الموقع'], limitations: ['بيانات اختبار'], requiredActions: ['مراجعة المشرف'], ...over,
});
const text = (r) => JSON.stringify(r.pages ?? r);

test('BOQ workbook: real xlsx, formulas with cached values, total, cover marked AI-GENERATED; bad line is flagged not invented', async () => {
  const items = [
    { ref: '1.1', description: 'بند اختباري أ', unit: 'م3', quantity: 10, rate: 50, source: 'D1 ص2' },
    { ref: '1.2', description: 'بند اختباري ب', unit: 'م2', quantity: 4.5, rate: 20 },
  ];
  const bytes = await boqWorkbook(meta(), { items, currency: 'TEST-CUR' });
  const r = await processXlsx(bytes);
  const all = text(r);
  assert.ok(all.includes(MARKING), 'cover carries the AI-generated / pending marking');
  assert.ok(all.includes('590'), 'total = 10×50 + 4.5×20 = 590');
  assert.ok(all.includes('TEST-CUR'));
  assert.ok(all.includes('TST-TEC-BOQ-0001'));
  // formulas really exist in the sheet xml (not just values)
  const JSZip = (await import('jszip')).default; const z = await JSZip.loadAsync(bytes);
  const xml = await z.file('xl/worksheets/sheet2.xml').async('string');
  assert.match(xml, /<f>D3\*E3<\/f><v>500<\/v>/); assert.match(xml, /<f>SUM\(F3:F4\)<\/f><v>590<\/v>/);

  // missing currency → no total is computed, and the sheet says so (nothing assumed)
  const noCur = await processXlsx(await boqWorkbook(meta(), { items, currency: null }));
  assert.ok(text(noCur).includes('غير محسوب'));
  assert.ok(text(noCur).includes('غير محددة'));
  // an item with a missing rate is flagged, not zero-filled
  const bad = await processXlsx(await boqWorkbook(meta(), { items: [{ ref: '9', description: 'x', unit: 'u', quantity: 3 }], currency: 'C' }));
  assert.ok(text(bad).includes('غير صالح') && text(bad).includes('غير محسوب'));
});

test('takeoff workbook: computed rows via the registry; incomplete rows go to «النواقص» instead of being guessed', async () => {
  const bytes = await takeoffWorkbook(meta({ title: '[اختبار] حصر' }), { rows: [
    { item: 'غرفة اختبار 1', module: 'area.rectangle', inputs: { length: 6, width: 4.5 }, source: 'D1' },
    { item: 'غرفة ناقصة', module: 'area.rectangle', inputs: { length: 5 }, source: 'D1' },
  ] });
  const r = await processXlsx(bytes); const all = text(r);
  assert.ok(all.includes('27'), '6×4.5 = 27');
  assert.ok(all.includes('غرفة ناقصة'));
  assert.ok(all.includes('النواقص'));
});

test('compliance rules: Compliant needs a provided value AND an evidence ref; otherwise Insufficient Information; overall is conservative', () => {
  const rows = complianceRows([
    { requirement: 'A', provided: '40 MPa', evidenceRef: 'D2 ص4', status: COMPLIANCE.C },
    { requirement: 'B', provided: '40 MPa', status: COMPLIANCE.C },                       // no evidence → downgraded
    { requirement: 'C', evidenceRef: 'D2', status: COMPLIANCE.CC },                       // no value → downgraded
    { requirement: 'D', provided: 'x', evidenceRef: 'D2', status: COMPLIANCE.NC, comment: 'انحراف' },
    { requirement: 'E', provided: 'y', evidenceRef: 'D3', status: 'something-else' },    // invalid status → insufficient
  ]);
  assert.deepEqual(rows.map((r) => r.status), [COMPLIANCE.C, COMPLIANCE.II, COMPLIANCE.II, COMPLIANCE.NC, COMPLIANCE.II]);
  assert.match(rows[1].note, /لا قيمة مقدَّمة و\/أو لا مرجع دليل/);
  assert.equal(complianceSummary(rows).overall, COMPLIANCE.NC, 'any Not Compliant → overall Not Compliant');
  assert.equal(complianceSummary(rows.filter((r) => r.requirement === 'A')).overall, COMPLIANCE.C);
  assert.equal(complianceSummary([{ requirement: 'Z', provided: 'v', evidenceRef: 'e', status: COMPLIANCE.CC }]).overall, COMPLIANCE.CC);
  assert.equal(complianceSummary([]).overall, COMPLIANCE.II, 'nothing to compare is never "compliant"');
  assert.equal(complianceSummary([{ requirement: 'Q', status: COMPLIANCE.II }]).overall, COMPLIANCE.II);
});

test('compliance workbook, cost workbook (zero baseline reported, no divide), schedule workbook (missing duration → no schedule)', async () => {
  const cw = text(await processXlsx(await complianceWorkbook(meta(), { rows: [{ requirement: 'مقاومة', specRef: 'S-1', provided: '40', evidenceRef: 'D2', status: COMPLIANCE.C }] })));
  assert.ok(cw.includes('Compliant') && cw.includes('مصفوفة المطابقة'));

  const co = text(await processXlsx(await costWorkbook(meta(), { currency: 'TEST-CUR', lines: [
    { ref: '1', description: 'أ', baseline: 100, actual: 120 }, { ref: '2', description: 'ب', baseline: 0, actual: 5 },
  ] })));
  assert.ok(co.includes('20'), '+20% on line 1');
  assert.ok(co.includes('غير معرَّف'), 'baseline 0 → percentage undefined, not Infinity');

  const sc = text(await processXlsx(await scheduleWorkbook(meta(), { activities: [
    { id: 'A', duration: 3, predecessors: [] }, { id: 'B', duration: 4, predecessors: ['A'] },
  ] })));
  assert.ok(sc.includes('7') && sc.includes('A ← B'));
  const bad = text(await processXlsx(await scheduleWorkbook(meta(), { activities: [{ id: 'A', predecessors: [] }] })));
  assert.ok(bad.includes('غير مُقدَّمة') && bad.includes('غير محسوبة'), 'a missing duration is reported, never assumed');
});

test('header & printable PDF-ready HTML: marking until approved; escapes HTML; lists sources/assumptions/exclusions/limitations/actions', () => {
  const pending = header(meta());
  assert.equal(pending.marking, MARKING);
  assert.equal(header(meta({ approval: { status: 'approved' } })).marking, null);
  assert.equal(header(meta()).rows.find(([k]) => k === 'حالة الاعتماد')[1].includes('غير معتمد'), true);
  assert.equal(header(meta({ docNo: null })).rows.find(([k]) => k === 'رقم المستند')[1], '(يصدر عند الاعتماد)');

  const html = printableHtml(meta({ title: '<script>alert(1)</script>' }), [{ title: 'نتائج', items: ['<img src=x onerror=1>'] }]);
  assert.ok(!html.includes('<script>alert') && !html.includes('<img src=x'), 'content is escaped');
  assert.ok(html.includes(MARKING) && html.includes('dir="rtl"') && html.includes('@page'));
  for (const t of ['المراجع المصدرية', 'الافتراضات', 'الاستبعادات', 'القيود والحدود', 'الإجراءات المطلوبة']) assert.ok(html.includes(t), t);
  assert.ok(html.includes('ليس اعتماداً هندسياً'));
  assert.ok(printableHtml(meta({ approval: { status: 'approved' } }), []).includes('معتمد من المشرف الفني'));
});

test('RFI sections never pad references: empty list says no confirmed references', () => {
  const s = rfiSections({ question: 'سؤال اختباري؟', issue: '', references: [], attachments: [] });
  assert.ok(JSON.stringify(s).includes('لا مراجع مؤكدة'));
  assert.ok(JSON.stringify(s).includes('مطلوب إدخال بشري'));
  const s2 = rfiSections({ question: 'q', issue: 'i', references: [{ title: 'مخطط', documentNumber: 'TST-ARC-0001', revision: 'B', locator: 'ص 3' }] });
  assert.ok(JSON.stringify(s2).includes('TST-ARC-0001 Rev B') && JSON.stringify(s2).includes('ص 3'));
});
