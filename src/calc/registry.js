// ─────────────────────────────────────────────────────────────
// Calculation framework (Phase 4). Deterministic code — NEVER LLM arithmetic.
//
// A calculation module is registered with:
//   id, version, name, formula (human text), inputs: { key: { unit, min?, max?, required, label } },
//   outputUnit, run(inputs) → { value, steps[] }
// `execute()` validates every input (presence, finite number, unit, range), runs the module, and
// returns a fully reproducible record:
//   { id, version, executedAt, inputs, units, assumptions, steps, output, outputUnit, formula,
//     status: 'ok'|'invalid', errors[], warnings[], verification: { status: 'unverified', ... } }
//
// Rules:
//   • a missing / non-numeric / out-of-range input makes the record `invalid` and produces NO output
//     (no defaults, no guessing — the caller marks the task BLOCKED and says what is missing);
//   • units must match the module's declared unit exactly (no silent conversion; convertUnit() is explicit);
//   • every result starts `unverified`; only verify() by a qualified reviewer changes that, and the
//     verification is recorded with who/when. The framework never certifies anything;
//   • only SAFE arithmetic modules are registered here (area, volume, length, BOQ, cost, variance,
//     schedule). Structural / electrical / HVAC / life-safety DESIGN calculations are deliberately
//     absent: they can be added later as separately validated modules via register().
// ─────────────────────────────────────────────────────────────
const modules = new Map();

export const CALC_FRAMEWORK_VERSION = '1.0.0';

/** Register a validated module. Re-registering the same id+version is refused (versions are immutable). */
export function register(mod) {
  for (const k of ['id', 'version', 'name', 'formula', 'inputs', 'run']) if (!mod[k]) throw new Error(`calc module missing «${k}»`);
  const key = `${mod.id}@${mod.version}`;
  if (modules.has(key)) throw new Error(`calc module ${key} already registered — bump the version instead`);
  if (mod.category === 'design') throw new Error('design calculations require an explicit validation record — not accepted by this registry version');
  modules.set(key, Object.freeze({ ...mod }));
  return key;
}
export const unregisterForTests = (key) => modules.delete(key);
export const getModule = (id, version) => {
  if (version) return modules.get(`${id}@${version}`) || null;
  const all = [...modules.values()].filter((m) => m.id === id);
  return all.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0] || null;
};
export const listModules = () => [...modules.values()].map(({ run, ...m }) => m); // eslint-disable-line no-unused-vars

/** Explicit, auditable unit conversion (length/area/volume metric only). Throws on unknown pairs. */
const TO_BASE = { mm: ['m', 0.001], cm: ['m', 0.01], m: ['m', 1], km: ['m', 1000], mm2: ['m2', 1e-6], cm2: ['m2', 1e-4], m2: ['m2', 1], mm3: ['m3', 1e-9], cm3: ['m3', 1e-6], m3: ['m3', 1], l: ['m3', 0.001] };
export function convertUnit(value, from, to) {
  const a = TO_BASE[from]; const b = TO_BASE[to];
  if (!a || !b || a[0] !== b[0]) throw new Error(`لا تحويل معرَّف من ${from} إلى ${to}`);
  return (value * a[1]) / b[1];
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param id module id   @param raw { key: number | { value, unit } }   @param opts { version?, assumptions?, now? }
 */
export function execute(id, raw, { version, assumptions = [], now = () => new Date().toISOString() } = {}) {
  const mod = getModule(id, version);
  if (!mod) throw new Error(`وحدة حساب غير معروفة: ${id}${version ? `@${version}` : ''}`);
  const errors = []; const warnings = []; const inputs = {}; const units = {};
  for (const [key, spec] of Object.entries(mod.inputs)) {
    const given = raw?.[key];
    const value = given && typeof given === 'object' ? given.value : given;
    const unit = given && typeof given === 'object' && given.unit ? given.unit : spec.unit;
    if (value === undefined || value === null || value === '') {
      if (spec.required !== false) errors.push({ code: 'missing', input: key, message: `المدخل «${spec.label || key}» مفقود` });
      continue;
    }
    if (!isNum(value)) { errors.push({ code: 'not-a-number', input: key, message: `المدخل «${spec.label || key}» ليس رقماً صالحاً` }); continue; }
    if (unit !== spec.unit) { errors.push({ code: 'unit-mismatch', input: key, message: `وحدة «${spec.label || key}» هي ${unit} والمطلوب ${spec.unit} — حوّلها صراحةً بـ convertUnit` }); continue; }
    if (spec.min !== undefined && value < spec.min) { errors.push({ code: 'out-of-range', input: key, message: `«${spec.label || key}» = ${value} أقل من الحد الأدنى ${spec.min}` }); continue; }
    if (spec.max !== undefined && value > spec.max) { errors.push({ code: 'out-of-range', input: key, message: `«${spec.label || key}» = ${value} أكبر من الحد الأقصى ${spec.max}` }); continue; }
    inputs[key] = value; units[key] = spec.unit;
  }
  Object.keys(raw || {}).forEach((k) => { if (!mod.inputs[k]) warnings.push({ code: 'unused-input', input: k, message: `مدخل غير مستخدم: ${k}` }); });

  const base = { id: mod.id, version: mod.version, name: mod.name, formula: mod.formula, frameworkVersion: CALC_FRAMEWORK_VERSION, executedAt: now(), inputs, units, assumptions: [...assumptions, ...(mod.assumptions || [])], outputUnit: mod.outputUnit, errors, warnings };
  if (errors.length) return { ...base, status: 'invalid', output: null, steps: [], verification: { status: 'unverified' } };

  let out;
  try { out = mod.run(inputs, { warn: (m) => warnings.push({ code: 'module', message: m }) }); }
  catch (e) { return { ...base, status: 'invalid', output: null, steps: [], errors: [{ code: 'module-error', message: e.message }], verification: { status: 'unverified' } }; }
  if (!isNum(out.value)) return { ...base, status: 'invalid', output: null, steps: out.steps || [], errors: [{ code: 'non-finite', message: 'نتيجة غير منتهية (قسمة على صفر أو مدخلات غير متسقة)' }], verification: { status: 'unverified' } };
  return { ...base, status: 'ok', output: round(out.value, mod.precision ?? 4), steps: out.steps || [], verification: { status: 'unverified' } };
}

const round = (v, p) => Math.round(v * 10 ** p) / 10 ** p;

/** A qualified reviewer verifies a result — recorded, never automatic. Re-running the module must reproduce the output. */
export function verify(record, { reviewer, role, at = new Date().toISOString(), comment = '' }) {
  if (!reviewer || !role) throw new Error('التحقق يتطلب اسم المراجع وصفته');
  if (record.status !== 'ok') throw new Error('لا يمكن التحقق من حساب غير صالح');
  const again = execute(record.id, Object.fromEntries(Object.entries(record.inputs).map(([k, v]) => [k, { value: v, unit: record.units[k] }])), { version: record.version, now: () => record.executedAt });
  const reproducible = again.status === 'ok' && again.output === record.output;
  return { ...record, verification: { status: reproducible ? 'verified' : 'failed-reproduction', reviewer, role, at, comment, reproducible } };
}

/** Re-run a stored record and report whether the stored output is still reproduced (quality gate #3). */
export function reproduce(record) {
  if (record.status !== 'ok') return { ok: false, reason: 'invalid-record' };
  try {
    const again = execute(record.id, Object.fromEntries(Object.entries(record.inputs).map(([k, v]) => [k, { value: v, unit: record.units[k] }])), { version: record.version });
    return { ok: again.status === 'ok' && again.output === record.output, recomputed: again.output, stored: record.output };
  } catch (e) { return { ok: false, reason: e.message }; }
}
