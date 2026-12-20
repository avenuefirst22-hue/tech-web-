// ─────────────────────────────────────────────────────────────
// Revision comparison + revision-conflict detection. Deterministic, no AI.
// compareDocuments reports WHAT TEXT/CELLS differ, not whether the change is acceptable.
// ─────────────────────────────────────────────────────────────
import { normalize } from './types.js';
import { revisionOrder } from './metadata.js';

const norm = (l) => normalize(l);
const MAX_LCS = 1500;

/** Line diff via LCS (capped), falling back to set difference for very large pages. */
export function diffLines(a, b) {
  const A = a.split('\n').map((s) => s.trim()).filter(Boolean);
  const B = b.split('\n').map((s) => s.trim()).filter(Boolean);
  const out = [];
  if (A.length > MAX_LCS || B.length > MAX_LCS) {
    const sa = new Set(A.map(norm)); const sb = new Set(B.map(norm));
    A.forEach((l) => { if (!sb.has(norm(l))) out.push({ type: 'removed', before: l }); });
    B.forEach((l) => { if (!sa.has(norm(l))) out.push({ type: 'added', after: l }); });
    return { changes: out, approximate: true };
  }
  const n = A.length; const m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = norm(A[i]) === norm(B[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0; let j = 0; const rem = []; const add = [];
  const flushPair = () => {
    const k = Math.max(rem.length, add.length);
    for (let x = 0; x < k; x++) {
      if (rem[x] !== undefined && add[x] !== undefined) out.push({ type: 'changed', before: rem[x], after: add[x] });
      else if (rem[x] !== undefined) out.push({ type: 'removed', before: rem[x] });
      else out.push({ type: 'added', after: add[x] });
    }
    rem.length = 0; add.length = 0;
  };
  while (i < n && j < m) {
    if (norm(A[i]) === norm(B[j])) { flushPair(); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) rem.push(A[i++]); else add.push(B[j++]);
  }
  while (i < n) rem.push(A[i++]);
  while (j < m) add.push(B[j++]);
  flushPair();
  return { changes: out, approximate: false };
}

const key = (p) => (p.label ? `L:${normalize(p.label)}` : `N:${p.n}`);

/** @param a older doc, b newer doc — each { pages, tables, name?, revision? } */
export function compareDocuments(a, b) {
  const warnings = [];
  const textChanges = [];
  const mapB = new Map(b.pages.map((p) => [key(p), p]));
  const used = new Set();
  for (const pa of a.pages) {
    const pb = mapB.get(key(pa));
    if (!pb) { textChanges.push({ locator: pa.label || `ص ${pa.n}`, type: 'page-removed', before: pa.text.slice(0, 300) }); continue; }
    used.add(key(pa));
    const { changes, approximate } = diffLines(pa.text, pb.text);
    if (approximate) warnings.push({ code: 'approximate-diff', message: `الصفحة/الورقة «${pa.label || pa.n}» كبيرة؛ المقارنة تقريبية.` });
    changes.forEach((c) => textChanges.push({ locator: pa.label ? `${pa.label}` : `ص ${pa.n}`, ...c }));
  }
  for (const pb of b.pages) if (!used.has(key(pb))) textChanges.push({ locator: pb.label || `ص ${pb.n}`, type: 'page-added', after: pb.text.slice(0, 300) });

  const cellChanges = [];
  const tb = new Map((b.tables || []).map((t) => [t.sheet ? `S:${normalize(t.sheet)}` : t.id, t]));
  for (const ta of a.tables || []) {
    const t2 = tb.get(ta.sheet ? `S:${normalize(ta.sheet)}` : ta.id);
    const where = ta.sheet ? `ورقة «${ta.sheet}»` : `جدول ${ta.id}`;
    if (!t2) { cellChanges.push({ where, type: 'table-removed' }); continue; }
    if (ta.rows.length !== t2.rows.length) cellChanges.push({ where, type: 'row-count', before: ta.rows.length, after: t2.rows.length });
    const rows = Math.min(ta.rows.length, t2.rows.length);
    for (let r = 0; r < rows; r++) {
      const cols = Math.max(ta.rows[r].length, t2.rows[r].length);
      for (let c = 0; c < cols; c++) {
        const x = ta.rows[r][c] ?? ''; const y = t2.rows[r][c] ?? '';
        if (norm(x) !== norm(y)) cellChanges.push({ where, type: 'cell', row: r + 1, col: c + 1, before: x, after: y });
      }
    }
  }
  const sheetsB = new Set((a.tables || []).map((t) => (t.sheet ? `S:${normalize(t.sheet)}` : t.id)));
  (b.tables || []).forEach((t) => { if (!sheetsB.has(t.sheet ? `S:${normalize(t.sheet)}` : t.id)) cellChanges.push({ where: t.sheet ? `ورقة «${t.sheet}»` : `جدول ${t.id}`, type: 'table-added' }); });

  if (a.pages.length !== b.pages.length) warnings.push({ code: 'page-count-differs', message: `عدد الصفحات/الأوراق اختلف (${a.pages.length} ← ${b.pages.length}).` });
  const unreadable = [...a.pages, ...b.pages].some((p) => p.needsOcr || p.unreadable);
  if (unreadable) warnings.push({ code: 'unreadable-pages', message: 'بعض الصفحات غير مقروءة؛ المقارنة لا تشملها وقد تكون ناقصة.' });
  return {
    summary: {
      textChanges: textChanges.length, cellChanges: cellChanges.length,
      added: textChanges.filter((c) => /added/.test(c.type)).length, removed: textChanges.filter((c) => /removed/.test(c.type)).length, changed: textChanges.filter((c) => c.type === 'changed').length,
      identical: !textChanges.length && !cellChanges.length,
    },
    textChanges, cellChanges, warnings,
  };
}

/**
 * Conflicting revisions inside one project. Returns [{ code, severity, documentNumber, message, docIds }].
 *  - same number + same revision but different content (hash)
 *  - more than one revision marked approved and not superseded
 *  - a newer revision exists while an older one is still the only approved one (info)
 *  - revision missing on a document that has siblings
 */
export function findRevisionConflicts(docs) {
  const out = [];
  const groups = new Map();
  docs.filter((d) => !d.archived && d.documentNumber).forEach((d) => {
    const k = `${d.projectId}::${d.documentNumber}`;
    (groups.get(k) || groups.set(k, []).get(k)).push(d);
  });
  for (const [, g] of groups) {
    if (g.length < 2) continue;
    const no = g[0].documentNumber;
    const byRev = new Map();
    g.forEach((d) => (byRev.get(d.revision || '?') || byRev.set(d.revision || '?', []).get(d.revision || '?')).push(d));
    for (const [rev, ds] of byRev) {
      if (rev === '?') out.push({ code: 'revision-missing', severity: 'warn', documentNumber: no, docIds: ds.map((d) => d.id), message: `«${no}»: مستند بلا رقم مراجعة بين مراجعات أخرى.` });
      if (new Set(ds.map((d) => d.hash)).size > 1) out.push({ code: 'same-revision-different-content', severity: 'error', documentNumber: no, docIds: ds.map((d) => d.id), message: `«${no}» Rev ${rev}: نسختان بالمراجعة نفسها لكن بمحتوى مختلف.` });
    }
    const approved = g.filter((d) => d.approvalStatus === 'approved');
    if (new Set(approved.map((d) => d.revision)).size > 1) out.push({ code: 'multiple-approved-revisions', severity: 'error', documentNumber: no, docIds: approved.map((d) => d.id), message: `«${no}»: أكثر من مراجعة معتمدة (${approved.map((d) => d.revision).join('، ')}) دون وسم القديمة كمستبدلة.` });
    const latest = [...g].sort((x, y) => revisionOrder(y.revision) - revisionOrder(x.revision))[0];
    if (approved.length && latest.approvalStatus !== 'approved' && latest.approvalStatus !== 'superseded' && revisionOrder(latest.revision) > Math.max(...approved.map((d) => revisionOrder(d.revision)))) {
      out.push({ code: 'newer-revision-not-approved', severity: 'info', documentNumber: no, docIds: [latest.id], message: `«${no}»: توجد مراجعة أحدث (${latest.revision}) غير معتمدة بعد؛ المعتمدة هي ${approved.map((d) => d.revision).join('، ')}.` });
    }
  }
  return out;
}
