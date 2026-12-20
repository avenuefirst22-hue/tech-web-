// ─────────────────────────────────────────────────────────────
// Metadata extraction: document number, revision, title, date, project code.
// Looks at the FILE NAME first (deliberate), then the first page text.
// Every field reports where it came from; nothing is invented — a field that
// could not be found is null and listed in `missing` so the UI/agents can say so.
// ─────────────────────────────────────────────────────────────
import { normalize } from './types.js';

// Typical numbering:  NDA-ARC-DWG-0001   PRJ-TEC-BOQ-0012   SPEC-0001   ABC_STR_0004
// NB: `\b` is NOT usable here — "_" is a word character, so "…-0007_Rev_C" has no boundary after "0007".
// Explicit alphanumeric look-arounds are used instead.
const DOC_NO = /(?<![A-Za-z0-9])([A-Z]{2,5}(?:[-_][A-Z0-9]{2,5}){1,3}[-_]\d{2,5})(?![A-Za-z0-9])/;
const REV = [
  /(?<![A-Za-z])rev(?:ision)?\.?[\s\-:_]*([A-Z]|\d{1,2})(?![A-Za-z0-9])/i,
  /مراجعه[\s:\-]*([A-Za-z]|\d{1,2})(?![A-Za-z0-9])/,
];
const DATE = /\b(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\b/;

export function extractMetadata({ name = '', text = '', knownProjectCodes = [] }) {
  const base = name.replace(/\.[A-Za-z0-9]+$/, '');
  const head = String(text).slice(0, 3000);
  const found = {}; const evidence = {};
  const take = (key, value, from) => { if (value && !found[key]) { found[key] = value; evidence[key] = from; } };

  for (const [src, label] of [[base, 'اسم الملف'], [head, 'الصفحة الأولى']]) {
    const m = src.match(DOC_NO);
    if (m) take('documentNumber', m[1].replace(/_/g, '-').toUpperCase(), label);
    for (const re of REV) {
      const r = src.match(re);
      if (r) take('revision', r[1].toUpperCase(), label);
    }
    const dt = src.match(DATE);
    if (dt) take('documentDate', dt[1], label);
  }

  const up = `${base} ${head}`.toUpperCase();
  const code = knownProjectCodes.find((c) => new RegExp(`(^|[^A-Z])${c}([^A-Z]|$)`).test(up));
  if (code) take('projectCode', code, 'اسم الملف/النص');

  // Title: first non-trivial line of text, else the file name without the number/revision noise.
  const line = String(text).split(/\r?\n/).map((l) => l.trim()).find((l) => l.length >= 6 && l.length <= 140 && !/^\d+$/.test(l));
  take('title', line || base.replace(DOC_NO, '').replace(/[-_]+/g, ' ').trim() || base, line ? 'الصفحة الأولى' : 'اسم الملف');

  const missing = ['documentNumber', 'revision'].filter((k) => !found[k]);
  return { ...found, evidence, missing, confidence: missing.length === 0 ? 'high' : missing.length === 1 ? 'medium' : 'low' };
}

/** Revisions sort: A < B < … < Z < 0 < 1 …  (letters before numbers is a common site convention; documented, not assumed). */
export function revisionOrder(rev) {
  const r = String(rev ?? '').toUpperCase();
  if (!r) return -1;
  if (/^[A-Z]$/.test(r)) return r.charCodeAt(0) - 64;
  if (/^\d+$/.test(r)) return 100 + Number(r);
  return -1;
}

export { normalize };
