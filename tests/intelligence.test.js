// Phase 6 — transparent analytics. FICTIONAL data only; every number here is a synthetic test value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rate, MIN_SAMPLE, percentile, median, mean } from '../src/intelligence/stats.js';
import { IssueRegister, detectPatterns, suggestCategory, CATEGORIES } from '../src/intelligence/issues.js';
import { agentScorecards } from '../src/intelligence/scorecard.js';
import { RiskRegister, matrixLevel } from '../src/intelligence/risk.js';
import { baselineForecast, compareWithActual, reviewCycleObservations, slipObservations } from '../src/intelligence/predict.js';
import { LessonsLearned } from '../src/intelligence/lessons.js';
import { generateRecommendations, decide } from '../src/intelligence/recommendations.js';
import { InstructionChanges } from '../src/intelligence/instructionChanges.js';
import { KnowledgeIntelligence } from '../src/intelligence/knowledge.js';
import { compareProjects } from '../src/intelligence/crossProject.js';
import { toCsv, toWorkbook, reportMeta, executiveOverview } from '../src/intelligence/reports.js';
import { processXlsx } from '../src/documents/processors/xlsx.js';
import { processFile } from '../src/documents/pipeline.js';
import { DocumentStore } from '../src/documents/store.js';
import { agentPrincipal, userPrincipal } from '../src/documents/permissions.js';
import { agents } from '../src/config/agents.js';
import { enc } from './helpers/office.js';

const sup = { id: 'sup', roles: ['supervisor'], projects: [] };
const eng = (projects = ['p1']) => ({ id: 'eng', roles: ['engineer'], projects });
const admin = { id: 'adm', roles: ['admin'], projects: [] };
const agentUser = { id: 'agent-x', kind: 'agent', roles: ['supervisor'], projects: ['p1'] };

test('stats: a rate always carries n; no denominator is MISSING (null), not zero; small n is flagged', () => {
  assert.deepEqual(rate(0, 0), { value: null, num: 0, n: 0, sufficient: false, confidence: 'insufficient', missing: true });
  const r = rate(2, 4); assert.equal(r.value, 0.5); assert.equal(r.n, 4); assert.equal(r.sufficient, false); assert.equal(r.confidence, 'insufficient');
  assert.equal(rate(10, 20).sufficient, true); assert.equal(rate(10, 20).confidence, 'medium'); assert.equal(rate(1, MIN_SAMPLE).sufficient, true);
  assert.equal(median([3, 1, 2]), 2); assert.equal(median([1, 2, 3, 4]), 2.5); assert.equal(percentile([1, 2, 3, 4, 5], 80), 4); assert.equal(mean([]), null);
});

test('issues: AI classification is a suggestion; humans confirm/correct/reject; closing needs a permitted human', () => {
  const reg = new IssueRegister();
  const i = reg.add({ projectId: 'p1', discipline: 'architectural', description: 'تعارض بين المخطط والمواصفة، بند مفقود', docRef: 'D1', revision: 'B', severity: 'high' });
  assert.equal(i.classification.category, 'drawing-discrepancy'); assert.equal(i.classification.confirmed, false); assert.notEqual(i.classification.confidence, 'high');
  assert.equal(suggestCategory('نص بلا كلمات مفتاحية').category, 'other');
  assert.throws(() => reg.review(i.id, eng(['p2']), { action: 'confirm' }), (e) => e.code === 'forbidden', 'a non-member cannot classify');
  reg.review(i.id, eng(), { action: 'correct', category: 'coordination' });
  assert.equal(reg.get(i.id).classification.category, 'coordination'); assert.equal(reg.get(i.id).classification.confirmed, true);
  assert.throws(() => reg.review(i.id, eng(), { action: 'correct', category: 'nonsense' }));
  assert.throws(() => reg.close(i.id, agentUser, 'x'), (e) => e.code === 'forbidden', 'an agent can never close');
  assert.throws(() => reg.close(i.id, eng(), ''), /سبب/);
  assert.equal(reg.get(i.id).status, 'open', 'nothing closed automatically');
  reg.close(i.id, sup, 'عولج'); assert.equal(reg.get(i.id).status, 'closed');
  assert.ok(reg.audit.some((a) => a.action === 'closed') && reg.audit.every(Object.isFrozen));
  assert.ok(Object.keys(CATEGORIES).length >= 9);
});

test('pattern detection: ≥3 occurrences needed; small samples are weak signals; correlation caveat; rejected excluded', () => {
  const reg = new IssueRegister({ now: () => 1000 });
  for (let k = 0; k < 4; k++) reg.add({ projectId: k % 2 ? 'p1' : 'p2', discipline: 'structural', description: 'خطأ في بند الكميات في BOQ' });
  reg.add({ projectId: 'p1', discipline: 'architectural', description: 'تأخير في الجدول' });
  reg.add({ projectId: 'p1', discipline: 'architectural', description: 'تأخير في الجدول' });
  const r = reg.add({ projectId: 'p1', discipline: 'structural', description: 'خطأ في بند الكميات' }); reg.review(r.id, eng(), { action: 'reject' });
  const out = detectPatterns(reg.list());
  assert.equal(out.patterns.length, 1);
  const p = out.patterns[0]; assert.equal(p.category, 'boq-error'); assert.equal(p.occurrences, 4, 'rejected classification not counted'); assert.deepEqual(p.projects.sort(), ['p1', 'p2']);
  assert.equal(p.statisticallyMeaningful, false, '4 cases are not statistically meaningful'); assert.match(p.note, /لا يثبت سبباً/); assert.ok(p.sources.length === 4 && p.suggestedAction);
  assert.equal(out.weakSignals.length, 1); assert.match(out.weakSignals[0].reason, /لا تكفي/);
  assert.ok(out.caveats.some((c) => /صغيرة/.test(c)) && out.caveats.some((c) => /آلية/.test(c)));
});

const stage = (id, status, actorIds, extra = {}) => ({ id, status, actorIds, startedAt: 1000, endedAt: 3000, reports: [], ...extra });
test('scorecard: rates carry n, no ranking or overall score, volume is informational, evidence quality counts supported findings only', () => {
  const tasks = [
    { id: 't1', status: 'completed', revisionCount: 1, request: { serviceId: 'drawing-review' }, stages: [stage('execution', 'done', ['arch'], { reports: [{ agentId: 'arch', report: { methodology: 'm', findings: [{ supported: true }, { supported: false }], nonconformities: [], confidence: { limitations: ['x'] }, missingInformation: [], humanDecisions: [], documentsReviewed: [{}] } }] }), stage('revision', 'done', ['arch'])] },
    { id: 't2', status: 'rejected', revisionCount: 0, request: { serviceId: 'drawing-review' }, stages: [stage('execution', 'done', ['arch']), stage('supervisor', 'rejected', [])] },
    { id: 't3', status: 'failed', revisionCount: 0, request: { serviceId: 'boq-review' }, failure: { agentId: 'qs', code: 'timeout' }, stages: [stage('execution', 'failed', ['qs'])] },
    { id: 't4', status: 'failed', revisionCount: 0, request: { serviceId: 'boq-review' }, failure: { agentId: 'qs', code: 'timeout' }, stages: [stage('execution', 'failed', ['qs'])] },
  ];
  const cards = agentScorecards(tasks); const arch = cards.find((c) => c.agentId === 'arch'); const qs = cards.find((c) => c.agentId === 'qs');
  assert.equal(arch.volume.tasks, 2); assert.match(arch.volume.note, /لا تُكافأ/);
  assert.deepEqual([arch.evidenceQuality.value, arch.evidenceQuality.n, arch.evidenceQuality.sufficient], [0.5, 2, false]);
  assert.equal(arch.revisionFrequency.n, 2); assert.equal(arch.supervisorRejectionRate.num, 1); assert.equal(arch.supervisorRejectionRate.n, 2);
  assert.equal(arch.avgExecutionMs.value, 2000); assert.ok(arch.outputCompleteness.value > 0);
  assert.equal(qs.failed.value, 1); assert.equal(qs.failed.n, 2); assert.deepEqual(qs.repeatedErrors, [{ code: 'timeout', count: 2 }]);
  assert.equal(qs.avgExecutionMs.missing, true, 'no completed stage → missing, not 0');
  assert.equal(qs.evidenceQuality.missing, true);
  assert.equal(arch.comparableAcrossDisciplines, false);
  for (const c of cards) { assert.equal('score' in c, false); assert.equal('rank' in c, false); }
  assert.deepEqual(agentScorecards([]), []);
});

test('risk register: evidence mandatory; AI suggests, a permitted human confirms; never "safe/unsafe"; agents/outsiders refused', () => {
  const reg = new RiskRegister({ now: () => Date.parse('2026-06-01') });
  assert.throws(() => reg.suggest({ projectId: 'p1', description: 'x', category: 'cost', evidence: [], impact: 'high', likelihood: 'high' }), /الدليل إلزامي/);
  assert.throws(() => reg.suggest({ projectId: 'p1', description: 'x', category: 'weird', evidence: ['e'] }), /فئة/);
  const r = reg.suggest({ projectId: 'p1', description: 'مخاطرة اختبارية', category: 'schedule', evidence: [{ docId: 'D1', locator: 'ص 2' }], impact: 'high', likelihood: 'medium' });
  assert.equal(r.suggestedLevel, 'high'); assert.equal(r.level, null); assert.equal(r.status, 'proposed');
  assert.equal(reg.summary('p1').confirmed.high, 0, 'unconfirmed suggestions do not count as risks'); assert.equal(reg.summary('p1').unconfirmedSuggestions, 1);
  assert.throws(() => reg.confirm(r.id, eng(['p2']), { level: 'high', owner: 'o', dueDate: '2026-07-01' }), (e) => e.code === 'forbidden');
  assert.throws(() => reg.confirm(r.id, agentUser, { level: 'high', owner: 'o', dueDate: '2026-07-01' }), (e) => e.code === 'forbidden', 'an agent cannot confirm a risk level');
  assert.throws(() => reg.confirm(r.id, sup, { level: 'high', owner: '', dueDate: '2026-07-01' }), /المسؤول/);
  reg.confirm(r.id, sup, { level: 'critical', owner: 'مهندس', dueDate: '2026-05-20' });
  assert.equal(reg.get(r.id).level, 'critical'); assert.equal(reg.get(r.id).history.at(-1).detail.differsFromSuggestion, true);
  const s = reg.summary('p1'); assert.equal(s.confirmed.critical, 1); assert.equal(s.overdue, 1); assert.ok(!('safe' in s) && !('unsafe' in s)); assert.match(s.disclaimer, /لا يحكم/);
  assert.equal(matrixLevel('low', 'low'), 'low'); assert.equal(matrixLevel('high', 'high'), 'critical'); assert.equal(matrixLevel('low', 'critical'), 'high'); assert.equal(matrixLevel('x', 'high'), null);
});

test('forecasts: below the minimum sample NO forecast (no invented probability); above it a labelled estimate with n, period, assumptions', () => {
  const few = baselineForecast([{ value: 5, at: 1 }, { value: 7, at: 2 }], { label: 'test' });
  assert.equal(few.status, 'insufficient-data'); assert.equal(few.have, 2); assert.ok(!('median' in few) && !('p80' in few));
  const obs = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, at: 1000 + i })); obs.push({ value: NaN, at: 5 });
  const f = baselineForecast(obs, { label: 'review', unit: 'day' });
  assert.equal(f.status, 'estimate'); assert.equal(f.n, 10); assert.equal(f.droppedInvalid, 1); assert.equal(f.median, 5.5); assert.equal(f.p80, 8); assert.match(f.kind, /تقدير/);
  assert.deepEqual(f.period, { from: 1000, to: 1009 }); assert.ok(f.assumptions.length >= 2 && f.missingData.length === 1);
  assert.equal(compareWithActual(f, 9).withinP80, false); assert.equal(compareWithActual(f, 6).withinP80, true); assert.equal(compareWithActual(few, 3).comparable, false);
  assert.deepEqual(slipObservations([{ plannedDays: 10, actualDays: 12 }, { plannedDays: 0, actualDays: 3 }, { plannedDays: 5 }]).map((o) => o.value), [20]);
  assert.deepEqual(reviewCycleObservations([{ createdAt: 1000, stages: [{ id: 'supervisor', startedAt: 4000 }] }, { createdAt: 5, stages: [] }]).map((o) => o.value), [3]);
});

test('lessons learned: only INDEXED are searchable; author cannot approve own; role checks; history kept', () => {
  const ll = new LessonsLearned();
  const l = ll.create(eng(), { projectId: 'p1', discipline: 'structural', issue: 'تأخر اعتماد الخرسانة', rootCause: 'مستند ناقص', resolution: 'إكمال', prevention: 'قائمة مستندات', category: 'material-rejection', projectType: 'سكني' });
  assert.throws(() => ll.create(eng(), { projectId: 'p1' }), /مطلوب/);
  assert.throws(() => ll.move(l.id, eng(), 'APPROVED'), /غير مسموح/, 'cannot skip states');
  ll.move(l.id, eng(), 'SUBMITTED');
  assert.throws(() => ll.move(l.id, { id: 'm', roles: ['management'], projects: ['p1'] }, 'REVIEW'), (e) => e.code === 'forbidden', 'a role without review rights cannot review');
  assert.throws(() => ll.move(l.id, agentUser, 'REVIEW'), (e) => e.code === 'forbidden', 'an agent cannot review lessons');
  ll.move(l.id, sup, 'REVIEW');
  assert.throws(() => ll.move(l.id, { id: 'eng', roles: ['supervisor'] }, 'APPROVED'), /بنفسه/, 'author cannot approve own lesson');
  ll.move(l.id, sup, 'APPROVED');
  assert.equal(ll.search({ q: 'الخرسانة' }).length, 0, 'APPROVED but not INDEXED is not shared knowledge yet');
  ll.move(l.id, sup, 'INDEXED');
  assert.equal(ll.search({ q: 'الخرسانة', discipline: 'structural' }).length, 1);
  assert.equal(ll.search({ q: 'الخرسانة', allowedProjects: ['p2'] }).length, 0, 'project access respected');
  assert.equal(ll.search({ q: 'الخرسانة', projectType: 'تجاري' }).length, 0);
  assert.deepEqual(ll.get(l.id).history.map((h) => h.to), ['DRAFT', 'SUBMITTED', 'REVIEW', 'APPROVED', 'INDEXED']); assert.deepEqual(ll.get(l.id).reviewers, ['sup']);
});

test('recommendations: need evidence; humans decide; deciding records only (no execution); outsiders refused', () => {
  const tasks = [
    { id: 'T1', status: 'blocked', request: { projectId: 'p1' }, blocker: { reason: 'لا مستندات', missing: ['مخططات'] }, stages: [] },
    { id: 'T2', status: 'awaiting_approval', request: { projectId: 'p1' }, stages: [{ id: 'supervisor', startedAt: 0 }], draft: { gates: { passed: false, gates: [{ id: 'evidence', status: 'fail', detail: 'x' }] } } },
  ];
  const patterns = [{ category: 'boq-error', categoryAr: 'خطأ كميات', discipline: 'structural', occurrences: 4, projects: ['p1'], confidence: 'insufficient', statisticallyMeaningful: false, sources: [{ id: 'ISS-1' }], suggestedAction: 'مراجعة' }, { category: 'x', projects: [], sources: [], occurrences: 3 }];
  const recs = generateRecommendations({ tasks, patterns, scorecards: [{ agentId: 'qs', repeatedErrors: [{ code: 'timeout', count: 2 }] }], now: 100 * 3600e3 });
  assert.deepEqual(recs.map((r) => r.type).sort(), ['additional-document', 'agent-instruction', 'quality-gate', 'recurring-issue', 'review-delayed']);
  assert.ok(recs.every((r) => r.evidence.length && r.status === 'open' && r.affectsEngineeringDecision), 'no evidence → no recommendation');
  const blockedRec = recs.find((r) => r.type === 'additional-document');
  assert.throws(() => decide(blockedRec, eng(['p2']), 'accept'), (e) => e.code === 'forbidden');
  assert.throws(() => decide(blockedRec, agentUser, 'accept'), (e) => e.code === 'forbidden', 'an agent cannot accept its own recommendation');
  decide(blockedRec, eng(), 'assign', { assignee: 'doc-controller-1', comment: 'يتابع' });
  assert.equal(blockedRec.assignee, 'doc-controller-1'); assert.equal(blockedRec.status, 'open'); assert.equal(blockedRec.comments.length, 1);
  decide(blockedRec, eng(), 'accept'); assert.equal(blockedRec.status, 'accepted'); assert.equal(blockedRec.decidedBy, 'eng');
  assert.throws(() => decide(blockedRec, eng(), 'assign', {}), /المكلَّف/); assert.throws(() => decide(blockedRec, eng(), 'nuke'), /غير معروف/);
  const instr = recs.find((r) => r.type === 'agent-instruction'); decide(instr, sup, 'defer'); assert.equal(instr.status, 'deferred');
  assert.throws(() => decide(instr, eng(), 'accept'), (e) => e.code === 'forbidden', 'a project-less recommendation is for the supervisor');
  assert.equal(typeof decide, 'function'); assert.equal('execute' in blockedRec, false);
});

test('instruction changes: every step needed, admin approval, staging must pass, nothing applied unless a caller-supplied apply runs; agents blocked', async () => {
  const ic = new InstructionChanges(); let applied = null;
  const c = ic.detect({ agentId: 'qs', issue: 'خطأ متكرر', evidence: [{ code: 'timeout', count: 5 }] });
  assert.throws(() => ic.detect({ agentId: 'qs' }), /مطلوبة/);
  assert.throws(() => ic.approve(c.id, admin), /الخطوة الحالية/, 'cannot approve before a proposal');
  assert.throws(() => ic.propose(c.id, agentUser, { before: 'a', after: 'b' }), (e) => e.code === 'forbidden');
  assert.throws(() => ic.propose(c.id, sup, { before: 'a', after: 'a' }), /يختلفا/);
  ic.propose(c.id, sup, { before: 'تعليمات قديمة', after: 'تعليمات محسّنة' });
  assert.throws(() => ic.approve(c.id, sup), (e) => e.code === 'forbidden', 'supervisor is not the administrator');
  assert.throws(() => ic.approve(c.id, agentUser), (e) => e.code === 'forbidden');
  ic.approve(c.id, admin);
  assert.throws(() => ic.authorizeDeploy(c.id, admin), /الخطوة الحالية/, 'staging first');
  assert.throws(() => ic.recordStaging(c.id, admin, { passed: 'yes', summary: 's' }), /مطلوبة/);
  ic.recordStaging(c.id, admin, { passed: true, summary: 'npm test 158/158' });
  await assert.rejects(() => ic.deploy(c.id, admin, async () => { applied = 'x'; }), /الخطوة الحالية/, 'cannot deploy before authorization');
  ic.authorizeDeploy(c.id, admin);
  await assert.rejects(() => ic.deploy(c.id, admin), /لا دالة تطبيق/); assert.equal(c.step, 'DEPLOY_AUTHORIZED', 'nothing happened without an apply function');
  await ic.deploy(c.id, admin, async (x) => { applied = x; });
  assert.deepEqual(applied, { agentId: 'qs', before: 'تعليمات قديمة', after: 'تعليمات محسّنة' }); assert.equal(c.step, 'DEPLOYED');
  assert.deepEqual(ic.audit.map((a) => a.action), ['detected', 'proposed', 'approved', 'staging-passed', 'deploy-authorized', 'deployed']);
  const c2 = ic.detect({ agentId: 'arch', issue: 'i', evidence: [1] }); ic.propose(c2.id, sup, { before: 'a', after: 'b' }); ic.approve(c2.id, admin);
  ic.recordStaging(c2.id, admin, { passed: false, summary: 'فشل' }); assert.equal(c2.step, 'REJECTED', 'failed staging stops the change');
});

const mkDoc = async (store, name, text, meta) => store.add(await processFile({ name, bytes: enc(text) }), { actor: 't', ...meta });
test('knowledge intelligence: approved/active docs only; project isolation; citations carry number+revision+locator; lessons kept separate', async () => {
  const store = new DocumentStore({ now: () => '2026-01-01T00:00:00.000Z' });
  const ok = await mkDoc(store, 'TST-STR-0001_RevB.txt', 'FICTIONAL grade C30 concrete slabs curing seven days.', { projectId: 'p1', approvalStatus: 'approved', discipline: 'structural' });
  await mkDoc(store, 'TST-STR-0002_RevA.txt', 'FICTIONAL grade C30 draft concrete note.', { projectId: 'p1', approvalStatus: 'draft', discipline: 'structural' });
  await mkDoc(store, 'TST-STR-0003_RevA.txt', 'FICTIONAL grade C30 rejected concrete note.', { projectId: 'p1', approvalStatus: 'rejected', discipline: 'structural' });
  await mkDoc(store, 'TST-STR-0004_RevA.txt', 'FICTIONAL grade C99 concrete in another project.', { projectId: 'p2', approvalStatus: 'approved', discipline: 'structural' });
  const ll = new LessonsLearned(); const l = ll.create(eng(), { projectId: 'p1', discipline: 'structural', issue: 'concrete curing missed', rootCause: 'r', resolution: 'res', prevention: 'p' });
  ['SUBMITTED'].forEach((s) => ll.move(l.id, eng(), s)); ll.move(l.id, sup, 'REVIEW'); ll.move(l.id, sup, 'APPROVED'); ll.move(l.id, sup, 'INDEXED');
  const ki = new KnowledgeIntelligence(store, ll);
  const p = agentPrincipal(agents.find((a) => a.id === 'struct'));
  const r = ki.search('concrete C30', { principal: p, projectId: 'p1' });
  assert.equal(r.hits.length, 1, 'draft/rejected/other-project are not knowledge'); assert.equal(r.hits[0].citation.documentNumber, 'TST-STR-0001'); assert.equal(r.hits[0].citation.revision, 'B'); assert.ok(r.hits[0].citation.locator, 'locator preserved');
  assert.equal(r.hits[0].context.scope, 'project-specific'); const r2 = ki.search('concrete curing', { principal: p, projectId: 'p1' });
  assert.equal(r2.lessons.length, 1); assert.equal(r2.lessons[0].scope, 'lesson-learned'); assert.equal(r2.hits.length, 1);
  assert.ok(r.limitations.some((x) => /BM25/.test(x))); assert.ok(['low', 'medium'].includes(r.confidence));
  assert.equal(ki.records('p1').length, 1); assert.equal(ki.records('p2').length, 1);
  ki.deactivate(ok.doc?.id || ok.id, sup, 'استُبدل'); assert.equal(ki.search('concrete C30', { principal: p, projectId: 'p1' }).hits.length, 0); assert.equal(ki.search('zzz', { principal: p, projectId: 'p1' }).confidence, 'none');
  assert.throws(() => ki.deactivate('x', sup, ''), /السبب/);
  const st = ki.stats('p1', ['structural', 'architectural']); assert.deepEqual(st.gaps.sort(), ['architectural', 'structural']); assert.equal(st.topSearches[0].n >= 1, true);
  assert.throws(() => ki.search('x', { principal: p }), /مشروع/);
});

test('cross-project: only projects the user may view; management gets aggregates without sources; others invisible', () => {
  const rec = [{ projectId: 'p1', metric: 'boq-variance', value: 4, n: 10, sources: ['D1'] }, { projectId: 'p2', metric: 'boq-variance', value: 8, n: 10, sources: ['D9'] }, { projectId: 'p3', metric: 'boq-variance', value: 1, n: 2, sources: ['D5'] }];
  const e = compareProjects(eng(['p1', 'p3']), rec, { metric: 'boq-variance' });
  assert.equal(e.mode, 'detail'); assert.deepEqual(e.rows.map((r) => r.projectId), ['p1', 'p3']); assert.equal(e.rows[1].sufficient, false); assert.ok(!JSON.stringify(e).includes('p2') && !JSON.stringify(e).includes('D9'));
  assert.equal(compareProjects(sup, rec).rows.length, 3);
  const m = compareProjects({ id: 'm', roles: ['management'], projects: ['p1', 'p2'] }, rec, { metric: 'boq-variance' });
  assert.equal(m.mode, 'aggregate'); assert.equal(m.projects, 2); assert.equal(m.value, 6); assert.ok(!JSON.stringify(m).includes('D1') && !('rows' in m));
  assert.equal(compareProjects({ id: 'x', roles: ['engineer'], projects: [] }, rec).rows.length, 0);
  assert.equal(compareProjects(null, rec).rows.length, 0);
});

test('reports: CSV carries metadata, guards formula injection, keeps missing empty; Excel has the meta sheet; overview distinguishes null from 0', async () => {
  const meta = reportMeta({ title: 'تقرير اختبار', period: { from: '2026-01-01', to: '2026-03-31' }, dataSource: 'سجلات الاختبار', filters: { project: 'p1' }, limitations: ['عينة صغيرة'], preparedBy: 'tester' });
  const csv = toCsv(meta, ['name', 'value'], [{ name: '=HYPERLINK("x")', value: 3 }, { name: 'ب, "ج"', value: null }]);
  assert.ok(csv.startsWith('\uFEFF')); for (const k of ['الفترة', 'مصدر البيانات', 'تاريخ الإنشاء', 'القيود', 'غير معتمد']) assert.ok(csv.includes(k), k);
  assert.ok(csv.includes("'=HYPERLINK"), 'formula neutralised'); assert.ok(csv.includes('"ب, ""ج"""') && csv.includes(',\n') === false || csv.includes('"ب, ""ج""",'));
  const x = JSON.stringify((await processXlsx(await toWorkbook(meta, ['name', 'value'], [{ name: 'a', value: 3 }, { name: 'b', value: null }]))).pages);
  assert.ok(x.includes('بيانات التقرير') && x.includes('—') && x.includes('عينة صغيرة'));
  const ov = executiveOverview({ tasks: [], deliverables: [] });
  assert.equal(ov.openTasks, 0); assert.equal(ov.criticalRisks, null, 'no risk register ≠ zero risks'); assert.equal(ov.activeProjects, null); assert.equal(ov.dataCompleteness.tasks, false);
});
