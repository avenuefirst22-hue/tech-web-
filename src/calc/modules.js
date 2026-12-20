// Safe, well-defined arithmetic modules. Importing this file registers them all.
// Add future VALIDATED modules in their own files and call register() — do not edit these in place
// (bump the version instead; registered versions are immutable).
import { register, execute } from './registry.js';

const num = (unit, label, extra = {}) => ({ unit, label, required: true, ...extra });

register({
  id: 'area.rectangle', version: '1.0.0', name: 'مساحة مستطيل', category: 'geometry', outputUnit: 'm2',
  formula: 'A = L × W', inputs: { length: num('m', 'الطول', { min: 0 }), width: num('m', 'العرض', { min: 0 }) },
  run: ({ length, width }) => ({ value: length * width, steps: [`A = ${length} × ${width}`] }),
});
register({
  id: 'area.triangle', version: '1.0.0', name: 'مساحة مثلث', category: 'geometry', outputUnit: 'm2',
  formula: 'A = ½ × b × h', inputs: { base: num('m', 'القاعدة', { min: 0 }), height: num('m', 'الارتفاع', { min: 0 }) },
  run: ({ base, height }) => ({ value: 0.5 * base * height, steps: [`A = 0.5 × ${base} × ${height}`] }),
});
register({
  id: 'area.circle', version: '1.0.0', name: 'مساحة دائرة', category: 'geometry', outputUnit: 'm2', assumptions: ['π = Math.PI (IEEE double)'],
  formula: 'A = π × r²', inputs: { radius: num('m', 'نصف القطر', { min: 0 }) },
  run: ({ radius }) => ({ value: Math.PI * radius ** 2, steps: [`A = π × ${radius}²`] }),
});
register({
  id: 'volume.box', version: '1.0.0', name: 'حجم متوازي مستطيلات', category: 'geometry', outputUnit: 'm3',
  formula: 'V = L × W × H', inputs: { length: num('m', 'الطول', { min: 0 }), width: num('m', 'العرض', { min: 0 }), height: num('m', 'الارتفاع', { min: 0 }) },
  run: ({ length, width, height }) => ({ value: length * width * height, steps: [`V = ${length} × ${width} × ${height}`] }),
});
register({
  id: 'volume.cylinder', version: '1.0.0', name: 'حجم أسطوانة', category: 'geometry', outputUnit: 'm3', assumptions: ['π = Math.PI'],
  formula: 'V = π × r² × h', inputs: { radius: num('m', 'نصف القطر', { min: 0 }), height: num('m', 'الارتفاع', { min: 0 }) },
  run: ({ radius, height }) => ({ value: Math.PI * radius ** 2 * height, steps: [`V = π × ${radius}² × ${height}`] }),
});
register({
  id: 'volume.slab', version: '1.0.0', name: 'حجم بلاطة من المساحة والسماكة', category: 'geometry', outputUnit: 'm3',
  assumptions: ['سماكة منتظمة', 'لا خصم للفتحات ما لم تُخصم من المساحة مسبقاً'],
  formula: 'V = A × t', inputs: { area: num('m2', 'المساحة', { min: 0 }), thickness: num('m', 'السماكة', { min: 0, max: 5 }) },
  run: ({ area, thickness }) => ({ value: area * thickness, steps: [`V = ${area} × ${thickness}`] }),
});
register({
  id: 'length.sum', version: '1.0.0', name: 'مجموع طولين', category: 'quantity', outputUnit: 'm',
  formula: 'L = a + b', inputs: { a: num('m', 'الطول الأول', { min: 0 }), b: num('m', 'الطول الثاني', { min: 0 }) },
  run: ({ a, b }) => ({ value: a + b, steps: [`L = ${a} + ${b}`] }),
});
register({
  id: 'length.perimeter-rectangle', version: '1.0.0', name: 'محيط مستطيل', category: 'geometry', outputUnit: 'm',
  formula: 'P = 2 × (L + W)', inputs: { length: num('m', 'الطول', { min: 0 }), width: num('m', 'العرض', { min: 0 }) },
  run: ({ length, width }) => ({ value: 2 * (length + width), steps: [`P = 2 × (${length} + ${width})`] }),
});
register({
  id: 'boq.extension', version: '1.0.0', name: 'امتداد بند BOQ', category: 'cost', outputUnit: 'currency', precision: 2,
  assumptions: ['العملة والضريبة وقاعدة التقريب يحددها المستند المصدر — لا تُفترض هنا'],
  formula: 'Amount = Quantity × Unit rate', inputs: { quantity: num('unit', 'الكمية', { min: 0 }), rate: num('currency', 'سعر الوحدة', { min: 0 }) },
  run: ({ quantity, rate }) => ({ value: quantity * rate, steps: [`Amount = ${quantity} × ${rate}`] }),
});
register({
  id: 'cost.percentage-variance', version: '1.0.0', name: 'نسبة الانحراف %', category: 'cost', outputUnit: '%', precision: 2,
  assumptions: ['الأساس (Baseline) هو الميزانية/المخطط ويجب ألا يساوي صفراً'],
  formula: 'Variance % = (Actual − Baseline) ÷ Baseline × 100', inputs: { baseline: num('currency', 'الأساس'), actual: num('currency', 'الفعلي') },
  run: ({ baseline, actual }) => {
    if (baseline === 0) return { value: NaN, steps: ['الأساس = 0 → النسبة غير معرَّفة'] };
    return { value: ((actual - baseline) / baseline) * 100, steps: [`(${actual} − ${baseline}) ÷ ${baseline} × 100`] };
  },
});
register({
  id: 'cost.variance-amount', version: '1.0.0', name: 'مبلغ الانحراف', category: 'cost', outputUnit: 'currency', precision: 2,
  formula: 'Variance = Actual − Baseline (موجب = تجاوز)', inputs: { baseline: num('currency', 'الأساس'), actual: num('currency', 'الفعلي') },
  run: ({ baseline, actual }) => ({ value: actual - baseline, steps: [`${actual} − ${baseline}`] }),
});
register({
  id: 'schedule.finish-date', version: '1.0.0', name: 'مدة نشاط من البداية إلى النهاية (أيام تقويمية)', category: 'schedule', outputUnit: 'day',
  assumptions: ['الأيام تقويمية؛ لا عطلات أو تقاويم عمل'],
  formula: 'Duration = FinishDay − StartDay', inputs: { startDay: num('day', 'يوم البدء', { min: 0 }), finishDay: num('day', 'يوم الانتهاء', { min: 0 }) },
  run: ({ startDay, finishDay }) => ({ value: finishDay - startDay, steps: [`${finishDay} − ${startDay}`] }),
});

// ── array-input helpers (validated by their own entry points, still recorded like any calculation) ──
/** Sum of BOQ line extensions: items = [{ ref, quantity, rate }] → total, with per-line records. */
export function boqTotal(items, { assumptions = [], currency = null } = {}) {
  const errors = []; const lines = [];
  if (!Array.isArray(items) || !items.length) return { status: 'invalid', errors: [{ code: 'missing', message: 'لا بنود' }], lines: [], output: null };
  if (!currency) errors.push({ code: 'currency-missing', message: 'العملة غير محددة في المستند المصدر — لا تُفترض' });
  items.forEach((it, i) => {
    const r = execute('boq.extension', { quantity: { value: it.quantity, unit: 'unit' }, rate: { value: it.rate, unit: 'currency' } }, { assumptions });
    if (r.status !== 'ok') errors.push(...r.errors.map((e) => ({ ...e, line: it.ref ?? i + 1 })));
    lines.push({ ref: it.ref ?? i + 1, ...r });
  });
  if (errors.length) return { status: 'invalid', errors, lines, output: null };
  const total = Math.round(lines.reduce((s, l) => s + l.output, 0) * 100) / 100;
  return { status: 'ok', currency, output: total, lines, formula: 'Total = Σ (Quantity × Rate)', assumptions, steps: lines.map((l) => `${l.ref}: ${l.inputs.quantity} × ${l.inputs.rate} = ${l.output}`), verification: { status: 'unverified' }, errors: [] };
}

/** Polygon area from coordinate pairs [[x,y],…] in metres. */
export function polygonArea(points) {
  const errors = [];
  if (!Array.isArray(points) || points.length < 3) errors.push({ code: 'missing', message: 'المضلع يحتاج 3 نقاط على الأقل' });
  else points.forEach((p, i) => { if (!Array.isArray(p) || p.length !== 2 || !p.every((n) => typeof n === 'number' && Number.isFinite(n))) errors.push({ code: 'not-a-number', message: `النقطة ${i + 1} غير صالحة` }); });
  const base = { id: 'area.polygon', version: '1.0.0', formula: 'Shoelace: A = ½ |Σ (xᵢ·yᵢ₊₁ − xᵢ₊₁·yᵢ)|', assumptions: ['المضلع بسيط (لا تقاطع ذاتي)', 'الإحداثيات بالمتر'], outputUnit: 'm2', inputs: { points }, units: { points: 'm' }, executedAt: new Date().toISOString() };
  if (errors.length) return { ...base, status: 'invalid', errors, output: null, steps: [], verification: { status: 'unverified' } };
  let s = 0; const steps = [];
  for (let i = 0; i < points.length; i++) { const [x1, y1] = points[i]; const [x2, y2] = points[(i + 1) % points.length]; const t = x1 * y2 - x2 * y1; s += t; steps.push(`(${x1}×${y2}) − (${x2}×${y1}) = ${t}`); }
  return { ...base, status: 'ok', output: Math.round((Math.abs(s) / 2) * 1e4) / 1e4, steps, errors: [], warnings: [], verification: { status: 'unverified' } };
}

/**
 * Basic forward-pass schedule: activities [{ id, duration (days), predecessors: [ids] }].
 * Returns early/late-free forward pass (ES/EF), project duration, and the activities on the longest path.
 * Uses ONLY supplied durations; a missing duration or an unknown/cyclic predecessor makes the result invalid.
 */
export function scheduleForwardPass(activities) {
  const errors = [];
  const byId = new Map();
  (activities || []).forEach((a) => {
    if (!a?.id) errors.push({ code: 'missing', message: 'نشاط بلا معرّف' });
    else if (byId.has(a.id)) errors.push({ code: 'duplicate', message: `معرّف مكرر: ${a.id}` });
    else byId.set(a.id, a);
    if (a && !(typeof a.duration === 'number' && Number.isFinite(a.duration) && a.duration >= 0)) errors.push({ code: 'missing', message: `مدة النشاط «${a?.id}» غير مُقدَّمة` });
  });
  (activities || []).forEach((a) => (a?.predecessors || []).forEach((p) => { if (!byId.has(p)) errors.push({ code: 'unknown-predecessor', message: `السابق «${p}» للنشاط «${a.id}» غير موجود` }); }));
  if (errors.length) return { status: 'invalid', errors, output: null };

  const ES = {}; const EF = {}; const state = {}; const via = {};
  const visit = (id, stack = []) => {
    if (state[id] === 2) return;
    if (state[id] === 1) throw new Error(`دورة في الاعتماديات: ${[...stack, id].join(' ← ')}`);
    state[id] = 1;
    const a = byId.get(id); let es = 0; let from = null;
    for (const p of a.predecessors || []) { visit(p, [...stack, id]); if (EF[p] > es) { es = EF[p]; from = p; } }
    ES[id] = es; EF[id] = es + a.duration; via[id] = from; state[id] = 2;
  };
  try { [...byId.keys()].forEach((id) => visit(id)); } catch (e) { return { status: 'invalid', errors: [{ code: 'cycle', message: e.message }], output: null }; }
  const duration = Math.max(...Object.values(EF));
  let end = Object.keys(EF).find((k) => EF[k] === duration); const path = [];
  while (end) { path.unshift(end); end = via[end]; }
  return { status: 'ok', output: duration, outputUnit: 'day', formula: 'ES = max(EF of predecessors); EF = ES + Duration', assumptions: ['اعتماديات نهاية-لبداية فقط', 'مدد مقدَّمة؛ لا تقويم عمل'], schedule: Object.fromEntries([...byId.keys()].map((id) => [id, { ES: ES[id], EF: EF[id] }])), longestPath: path, steps: [...byId.keys()].map((id) => `${id}: ES=${ES[id]}, EF=${EF[id]}`), errors: [], verification: { status: 'unverified' } };
}
