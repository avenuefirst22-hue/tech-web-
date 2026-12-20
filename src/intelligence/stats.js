// Small-sample guards used by EVERY Phase 6 number. A percentage is never shown without its n,
// and a "pattern" below the minimum sample is labelled a weak signal, not a finding.
export const MIN_SAMPLE = 5;       // below this a rate is shown but marked insufficient
export const MIN_OCCURRENCES = 3;  // below this a repeated issue is a weak signal, not a pattern
export const MIN_FORECAST = 8;     // below this no forecast is produced at all

export function confidenceFor(n) { return n < MIN_SAMPLE ? 'insufficient' : n < 15 ? 'low' : n < 40 ? 'medium' : 'high'; }

/** { value, n, num, sufficient, confidence } — value is null when there is no denominator (missing ≠ 0). */
export function rate(num, den) {
  if (!den) return { value: null, num: 0, n: 0, sufficient: false, confidence: 'insufficient', missing: true };
  return { value: num / den, num, n: den, sufficient: den >= MIN_SAMPLE, confidence: confidenceFor(den), missing: false };
}
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
export const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const stddev = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
/** nearest-rank percentile */
export const percentile = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]; };
