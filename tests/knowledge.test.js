// Knowledge-base interface (in-memory implementation) — metadata rules and honest ingesters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryKnowledgeBase, KnowledgeBase, validateMetadata, ingesters, ingesterFor, knowledgeBases } from '../src/knowledge/index.js';

const meta = (over = {}) => ({ title: 'مستند اختباري خيالي', documentNumber: 'TST-0001', revision: 'A', discipline: 'إنشائي', project: 'NDA', source: 'اختبار', approvalStatus: 'approved', ...over });

test('every discipline has its own knowledge base and all start EMPTY (nothing is claimed to be loaded)', () => {
  assert.equal(knowledgeBases.length, 13);
  assert.ok(knowledgeBases.every((k) => k.status === 'empty'));
  assert.equal(new Set(knowledgeBases.map((k) => k.id)).size, knowledgeBases.length);
});

test('metadata: all seven fields are required and the approval status is validated', () => {
  assert.deepEqual(validateMetadata(meta()), []);
  for (const f of ['title', 'documentNumber', 'revision', 'discipline', 'project', 'source', 'approvalStatus']) {
    assert.ok(validateMetadata(meta({ [f]: '' })).some((p) => p.includes(f)), f);
  }
  assert.ok(validateMetadata(meta({ approvalStatus: 'maybe' })).some((p) => p.includes('approvalStatus')));
});

test('ingest rejects incomplete metadata; search returns only ingested text with a citable locator', async () => {
  const kb = new InMemoryKnowledgeBase('kb.structural');
  await assert.rejects(kb.ingest({ metadata: meta({ revision: '' }), chunks: [] }), (e) => e.problems.length === 1);
  const { id } = await kb.ingest({ metadata: meta(), chunks: [{ text: 'نص اختباري عن عنصر وهمي', locator: 'قسم 2' }, { text: 'نص آخر', locator: 'قسم 3' }] });
  const hits = await kb.search('عنصر وهمي');
  assert.equal(hits.length, 1);
  assert.deepEqual([hits[0].docId, hits[0].documentNumber, hits[0].revision, hits[0].locator], [id, 'TST-0001', 'A', 'قسم 2']);
  assert.deepEqual(await kb.search('شيء غير موجود'), [], 'no match → nothing invented');
});

test('metadata-only documents are marked as having no readable content', async () => {
  const kb = new InMemoryKnowledgeBase('kb.contracts');
  const { id } = await kb.ingest({ metadata: meta({ discipline: 'عقود' }), chunks: [] });
  assert.equal((await kb.get(id)).contentAvailable, false);
  assert.equal((await kb.list()).length, 1);
  assert.equal(await kb.get('nope'), null);
});

test('unknown bases are refused; the abstract interface and planned ingesters fail loudly', async () => {
  assert.throws(() => new InMemoryKnowledgeBase('kb.unknown'));
  await assert.rejects(new KnowledgeBase('kb.general').search('x'), /not implemented/);
  assert.throws(() => ingesterFor('pdf'), /غير مُنفَّذ/);
  assert.throws(() => ingesterFor('scanned'), /غير مُنفَّذ/);
  assert.throws(() => ingesterFor('nope'), /غير معروف/);
  assert.ok(ingesterFor('boq-xlsx'));
  assert.ok(Object.values(ingesters).some((i) => i.status === 'planned'));
});
