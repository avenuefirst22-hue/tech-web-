// ─────────────────────────────────────────────────────────────
// Transparent statistical baselines (Phase 6 §7). No machine learning, no invented probabilities.
//   baselineForecast(values) → { status:'estimate', mean, median, p80, … } or { status:'insufficient-data' }.
// Always: sample size, data period, assumptions, missing data, "estimate not outcome".
// ─────────────────────────────────────────────────────────────
import { MIN_FORECAST, mean, median, stddev, percentile, confidenceFor } from './stats.js';

/** @param observations [{ value:number, at:timestamp }] */
export function baselineForecast(observations, { label, unit, minSamples = MIN_FORECAST } = {}) {
  const clean = (observations || []).filter((o) => Number.isFinite(o?.value));
  const dropped = (observations || []).length - clean.length;
  const base = { label, unit, n: clean.length, droppedInvalid: dropped };
  if (clean.length < minSamples) return { ...base, status: 'insufficient-data', needed: minSamples, have: clean.length, message: `لا تنبؤ: المتاح ${clean.length} من ${minSamples} مشاهدة على الأقل.` };
  const v = clean.map((o) => o.value); const at = clean.map((o) => o.at).filter(Number.isFinite);
  return { ...base, status: 'estimate', kind: 'تقدير وليس نتيجة مؤكدة', mean: mean(v), median: median(v), p80: percentile(v, 80), stddev: stddev(v),
    confidence: confidenceFor(clean.length), period: at.length ? { from: Math.min(...at), to: Math.max(...at) } : null,
    assumptions: ['المشاهدات السابقة تمثل الظروف القادمة', 'لا موسمية ولا تغيّر في طريقة العمل', 'النطاق = السجلات المتاحة للمستخدم فقط'],
    missingData: dropped ? [`${dropped} مشاهدة غير صالحة استُبعدت`] : [] };
}

/** Compare an earlier estimate with what actually happened. */
export function compareWithActual(forecast, actual) {
  if (forecast.status !== 'estimate' || !Number.isFinite(actual)) return { comparable: false };
  const err = actual - forecast.median;
  return { comparable: true, forecastMedian: forecast.median, p80: forecast.p80, actual, error: err, withinP80: actual <= forecast.p80 };
}

/** Review-cycle duration baseline from real tasks: createdAt → supervisor stage start (decision wait excluded). */
export function reviewCycleObservations(tasks) {
  return tasks.map((t) => { const s = t.stages?.find((x) => x.id === 'supervisor'); return s?.startedAt && t.createdAt ? { value: (s.startedAt - t.createdAt) / 1000, at: t.createdAt } : null; }).filter(Boolean);
}
/** Schedule slip observations from supplied planned vs actual finish (days). Needs both; otherwise skipped, never guessed. */
export function slipObservations(rows) { return (rows || []).filter((r) => Number.isFinite(r.plannedDays) && Number.isFinite(r.actualDays) && r.plannedDays > 0).map((r) => ({ value: (r.actualDays - r.plannedDays) / r.plannedDays * 100, at: r.at })); }
