// Structured report: manifest honesty, evidence checking, 12-section rendering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildManifest, normalizeReport, renderReport, REPORT_SCHEMA } from '../src/engine/report.js';
import { reportObject } from './fixtures.js';

const docs = [{ code: 'TST-1', title: 'ملف-اختبار-خيالي.pdf', type: 'مخطط' }, { code: 'TST-2', title: 'وثيقة-اسم-فقط.pdf', type: 'مخطط' }];

test('manifest: a document counts as readable only when its content actually arrived', () => {
  const m = buildManifest({ documents: docs, files: [{ name: 'ملف-اختبار-خيالي.pdf' }], excerpts: [] });
  assert.equal(m[0].id, 'D1');
  assert.equal(m[0].contentAvailable, true);
  assert.equal(m[1].contentAvailable, false, 'metadata only');
  const none = buildManifest({ documents: docs });
  assert.ok(none.every((d) => !d.contentAvailable));
  const extra = buildManifest({ documents: [], excerpts: [{ name: 'جدول.xlsx', text: 'x' }] });
  assert.deepEqual(extra.map((d) => [d.id, d.contentAvailable]), [['D1', true]], 'files that arrive without a register entry are still listed');
});

test('evidence: findings citing readable documents are supported; unknown or unreadable ones are not', () => {
  const manifest = buildManifest({ documents: docs, excerpts: [{ name: docs[0].title, text: 'نص' }] });
  const r = normalizeReport(reportObject(), { manifest, selfId: 'arch' });
  assert.equal(r.findings[0].supported, true);
  assert.equal(r.findings[1].supported, false, 'D9 does not exist in the manifest');
  assert.equal(r.findings[1].evidence.length, 0, 'the unknown citation is dropped');
  assert.ok(r.confidence.limitations.some((l) => l.includes('أُسقط 1 دليل')));
  const md = renderReport(r, { compact: true });
  assert.ok(md.includes('غير مدعومة بدليل'), 'unsupported findings are flagged in the readable report');
  assert.ok(md.includes('D1'));
});

test('evidence: with no readable document the confidence is forced to low and the limitation is stated', () => {
  const manifest = buildManifest({ documents: docs });
  const r = normalizeReport(reportObject({ confidence: { level: 'high', limitations: [] } }), { manifest, selfId: 'arch' });
  assert.equal(r.confidence.level, 'low');
  assert.ok(r.confidence.limitations[0].includes('لم يُتَح للنموذج محتوى أي وثيقة'));
  assert.ok(r.findings.every((f) => !f.supported));
  assert.ok(renderReport(r, { compact: true }).includes('بيانات وصفية فقط'));
});

test('collaboration requests from a report are limited to real, other agents', () => {
  const r = normalizeReport(reportObject(), { manifest: [], selfId: 'arch' });
  assert.deepEqual(r.collaborationRequests.map((q) => [q.from, q.to]), [['arch', 'struct']]);
});

test('normalize never throws on garbage and clamps bad values', () => {
  for (const bad of [null, undefined, 'x', 42, [], {}, { findings: 'no', confidence: 7 }]) {
    const r = normalizeReport(bad, { manifest: [] });
    assert.equal(r.confidence.level, 'low');
    assert.deepEqual(r.findings, []);
  }
  const r = normalizeReport({ findings: [{ severity: 'catastrophic', statement: 'x' }, { statement: '' }] }, { manifest: [] });
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].severity, 'info');
});

test('the full report has the 12 required sections in order', () => {
  const manifest = buildManifest({ documents: docs, excerpts: [{ name: docs[0].title, text: 'نص' }] });
  const r = normalizeReport(reportObject(), { manifest, selfId: 'arch' });
  const md = renderReport(r, { taskLabel: 'T-001 · اختبار', discipline: 'معماري' });
  const titles = ['تعريف المهمة', 'التخصص المكلَّف', 'الوثائق التي روجعت', 'منهجية المراجعة', 'النتائج', 'الملاحظات', 'عدم المطابقات',
    'المعلومات الناقصة', 'التوصيات', 'المراجع والأدلة', 'الثقة والقيود', 'قرارات بشرية مطلوبة'];
  let at = -1;
  titles.forEach((t, i) => {
    const idx = md.indexOf(`${i + 1}. ${t}`);
    assert.ok(idx > at, `section ${i + 1} "${t}" missing or out of order`);
    at = idx;
  });
  assert.ok(md.includes('**روجعت بمحتواها**'));
});

test('the JSON schema is strict (all fields required, no extra properties) so providers enforce the shape', () => {
  const walk = (s, path = 'root') => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false, `${path} must forbid extra properties`);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), `${path} must require every property`);
      Object.entries(s.properties).forEach(([k, v]) => walk(v, `${path}.${k}`));
    }
    if (s.type === 'array' && s.items) walk(s.items, `${path}[]`);
  };
  walk(REPORT_SCHEMA);
});
