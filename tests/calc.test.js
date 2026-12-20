// Phase 4 — deterministic calculation framework. Fictional numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, verify, reproduce, convertUnit, listModules, register, getModule } from '../src/calc/registry.js';
import { boqTotal, polygonArea, scheduleForwardPass } from '../src/calc/modules.js';

const fixedNow = () => '2026-01-01T00:00:00.000Z';

test('area / volume / length: correct result, recorded formula, inputs, units, steps, version and date', () => {
  const r = execute('area.rectangle', { length: 6, width: 4.5 }, { now: fixedNow });
  assert.equal(r.status, 'ok'); assert.equal(r.output, 27); assert.equal(r.outputUnit, 'm2');
  assert.equal(r.formula, 'A = L × W'); assert.deepEqual(r.inputs, { length: 6, width: 4.5 }); assert.deepEqual(r.units, { length: 'm', width: 'm' });
  assert.equal(r.version, '1.0.0'); assert.equal(r.executedAt, '2026-01-01T00:00:00.000Z'); assert.ok(r.steps.length >= 1);
  assert.equal(r.verification.status, 'unverified', 'never auto-verified');
  assert.equal(execute('volume.box', { length: 2, width: 3, height: 4 }).output, 24);
  assert.equal(execute('volume.slab', { area: { value: 27, unit: 'm2' }, thickness: 0.2 }).output, 5.4);
  assert.equal(execute('area.circle', { radius: 1 }).output, 3.1416);
  assert.equal(execute('area.triangle', { base: 4, height: 3 }).output, 6);
  assert.equal(execute('length.perimeter-rectangle', { length: 5, width: 3 }).output, 16);
  assert.equal(polygonArea([[0, 0], [4, 0], [4, 3], [0, 3]]).output, 12);
});

test('missing, non-numeric, wrong-unit and out-of-range inputs produce NO result (no defaults, no guessing)', () => {
  const miss = execute('area.rectangle', { length: 5 });
  assert.equal(miss.status, 'invalid'); assert.equal(miss.output, null); assert.equal(miss.errors[0].code, 'missing'); assert.match(miss.errors[0].message, /العرض/);
  assert.equal(execute('area.rectangle', { length: 'abc', width: 2 }).errors[0].code, 'not-a-number');
  assert.equal(execute('area.rectangle', { length: NaN, width: 2 }).errors[0].code, 'not-a-number');
  assert.equal(execute('area.rectangle', { length: -1, width: 2 }).errors[0].code, 'out-of-range');
  assert.equal(execute('volume.slab', { area: { value: 10, unit: 'm2' }, thickness: 9 }).errors[0].code, 'out-of-range', 'implausible thickness is rejected');
  const unit = execute('area.rectangle', { length: { value: 600, unit: 'cm' }, width: 4 });
  assert.equal(unit.errors[0].code, 'unit-mismatch', 'no silent unit conversion');
  assert.equal(execute('area.rectangle', { length: { value: convertUnit(600, 'cm', 'm'), unit: 'm' }, width: 4 }).output, 24, 'explicit conversion works');
  assert.throws(() => convertUnit(1, 'm', 'm2'));
  assert.ok(execute('area.rectangle', { length: 1, width: 1, extra: 3 }).warnings.some((w) => w.code === 'unused-input'));
  assert.throws(() => execute('no.such.calc', {}), /غير معروفة/);
});

test('cost: percentage variance, BOQ extension, division by zero is refused, currency is never assumed', () => {
  assert.equal(execute('cost.percentage-variance', { baseline: { value: 200, unit: 'currency' }, actual: { value: 230, unit: 'currency' } }).output, 15);
  assert.equal(execute('cost.percentage-variance', { baseline: { value: 200, unit: 'currency' }, actual: { value: 170, unit: 'currency' } }).output, -15);
  const zero = execute('cost.percentage-variance', { baseline: { value: 0, unit: 'currency' }, actual: { value: 5, unit: 'currency' } });
  assert.equal(zero.status, 'invalid'); assert.equal(zero.errors[0].code, 'non-finite');
  assert.equal(execute('boq.extension', { quantity: { value: 12.5, unit: 'unit' }, rate: { value: 8.2, unit: 'currency' } }).output, 102.5);
  const items = [{ ref: '1', quantity: 10, rate: 5 }, { ref: '2', quantity: 20, rate: 2.5 }];
  const noCur = boqTotal(items);
  assert.equal(noCur.status, 'invalid'); assert.ok(noCur.errors.some((e) => e.code === 'currency-missing'), 'currency must come from the source document');
  const tot = boqTotal(items, { currency: 'TESTCUR' });
  assert.equal(tot.status, 'ok'); assert.equal(tot.output, 100);
  const bad = boqTotal([{ ref: '3', quantity: 5 }], { currency: 'TESTCUR' });
  assert.equal(bad.status, 'invalid'); assert.equal(bad.errors[0].line, '3');
});

test('schedule forward pass uses only supplied durations; missing/cyclic/unknown inputs are rejected', () => {
  const acts = [{ id: 'A', duration: 3, predecessors: [] }, { id: 'B', duration: 5, predecessors: ['A'] }, { id: 'C', duration: 2, predecessors: ['A'] }, { id: 'D', duration: 4, predecessors: ['B', 'C'] }];
  const r = scheduleForwardPass(acts);
  assert.equal(r.status, 'ok'); assert.equal(r.output, 12); assert.deepEqual(r.longestPath, ['A', 'B', 'D']); assert.equal(r.schedule.D.ES, 8);
  assert.equal(scheduleForwardPass([{ id: 'A', predecessors: [] }]).errors[0].code, 'missing');
  assert.equal(scheduleForwardPass([{ id: 'A', duration: 1, predecessors: ['Z'] }]).errors[0].code, 'unknown-predecessor');
  assert.equal(scheduleForwardPass([{ id: 'A', duration: 1, predecessors: ['B'] }, { id: 'B', duration: 1, predecessors: ['A'] }]).errors[0].code, 'cycle');
  assert.equal(execute('schedule.finish-date', { startDay: 10, finishDay: 25 }).output, 15);
});

test('verification is recorded, requires a named reviewer, and demands reproducibility', () => {
  const r = execute('area.rectangle', { length: 3, width: 3 });
  assert.throws(() => verify(r, {}), /المراجع/);
  const v = verify(r, { reviewer: 'مراجع تجريبي', role: 'مهندس مؤهل', at: '2026-02-02' });
  assert.equal(v.verification.status, 'verified'); assert.equal(v.verification.reviewer, 'مراجع تجريبي'); assert.equal(v.verification.reproducible, true);
  const tampered = { ...r, output: 999 };
  assert.equal(verify(tampered, { reviewer: 'x', role: 'y' }).verification.status, 'failed-reproduction', 'a stored result that does not reproduce is never "verified"');
  assert.equal(reproduce(r).ok, true); assert.equal(reproduce(tampered).ok, false);
  assert.throws(() => verify(execute('area.rectangle', { length: 1 }), { reviewer: 'x', role: 'y' }), /غير صالح/);
});

test('registry: versions are immutable, design calculations are refused, modules are listed', () => {
  assert.throws(() => register({ ...getModule('area.rectangle') }), /already registered/);
  assert.throws(() => register({ id: 'struct.beam', version: '1.0.0', name: 'x', formula: 'x', inputs: {}, run: () => ({ value: 1 }), category: 'design' }), /validation record/);
  const ids = listModules().map((m) => m.id);
  for (const must of ['area.rectangle', 'volume.box', 'boq.extension', 'cost.percentage-variance', 'schedule.finish-date']) assert.ok(ids.includes(must), must);
  assert.ok(!ids.some((i) => /struct|electrical|hvac|load|fire/i.test(i)), 'no design/life-safety calculation is registered');
});
