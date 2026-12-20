// ─────────────────────────────────────────────────────────────
// DocumentStore — the project document library + per-discipline knowledge collections.
//
// In-memory implementation behind a small contract (add / get / list / setStatus /
// assign / archive / retrieve). Phase 5 swaps the storage for Supabase tables + private
// Storage without changing callers.
//
// Governance baked in:
//   • every document belongs to ONE project; retrieval never crosses projects;
//   • duplicates (same SHA-256 in the same project) are rejected, not silently stored twice;
//   • a newer revision never replaces an older one — the old one stays, status 'superseded' only
//     when a human/approval flow says so (store.supersede), and conflicts are reported;
//   • every mutating action is appended to an audit trail that callers cannot rewrite.
// ─────────────────────────────────────────────────────────────
import { collectionOf, docTypeById, disciplineById, APPROVAL, tokens, normalize } from './types.js';
import { chunkDocument } from './chunker.js';
import { canAccess } from './permissions.js';
import { findRevisionConflicts, compareDocuments } from './compare.js';
import { revisionOrder } from './metadata.js';

let seq = 0;
const nextId = () => `DOC-${String(++seq).padStart(4, '0')}`;

const K1 = 1.5; const B = 0.75;

export class DocumentStore {
  constructor({ now = () => new Date().toISOString() } = {}) {
    this.docs = new Map();      // id → document
    this.chunks = [];           // all chunks (rebuilt index per doc on add)
    this.audit = [];            // append-only
    this.now = now;
  }

  log(action, actor, docId, detail = {}) {
    this.audit.push(Object.freeze({ at: this.now(), action, actor: actor || 'system', docId, ...detail }));
  }

  /**
   * @param processed result of pipeline.processFile
   * @param meta { projectId, actor, source, approvalStatus?, discipline?, docType?, documentNumber?, revision?, title?, access? }
   *   user-supplied meta wins over extracted metadata (and is marked as such).
   * @returns { ok, doc } | { ok:false, error, duplicateOf? }
   */
  add(processed, meta) {
    if (!meta?.projectId) return { ok: false, error: 'missing-project', message: 'كل مستند يجب أن يتبع مشروعاً.' };
    const dup = [...this.docs.values()].find((d) => d.projectId === meta.projectId && d.hash === processed.hash && !d.archived);
    if (dup) { this.log('duplicate-rejected', meta.actor, dup.id, { name: processed.name }); return { ok: false, error: 'duplicate', duplicateOf: dup.id, message: `الملف مطابق تماماً للمستند ${dup.id} («${dup.title}»).` }; }

    const approval = APPROVAL.includes(meta.approvalStatus) ? meta.approvalStatus : 'unknown';
    const discipline = meta.discipline || processed.classification?.discipline || 'general';
    const id = nextId();
    const doc = {
      id, projectId: meta.projectId, name: processed.name, size: processed.size, hash: processed.hash,
      title: meta.title || processed.metadata?.title || processed.name,
      documentNumber: meta.documentNumber ?? processed.metadata?.documentNumber ?? null,
      revision: meta.revision ?? processed.metadata?.revision ?? null,
      docType: meta.docType || processed.classification?.docType || 'other',
      discipline, collection: collectionOf(discipline),
      source: meta.source || 'upload', uploadedAt: this.now(), uploadedBy: meta.actor || 'unknown',
      approvalStatus: approval, access: meta.access || { restricted: false, agents: [], roles: null },
      status: processed.status, pageCount: processed.pageCount, warnings: processed.warnings || [], flags: processed.flags || {},
      metadataSource: { documentNumber: meta.documentNumber ? 'user' : 'extracted', revision: meta.revision ? 'user' : 'extracted', discipline: meta.discipline ? 'user' : 'classified', docType: meta.docType ? 'user' : 'classified' },
      classification: processed.classification, extractedMetadata: processed.metadata,
      pages: processed.pages || [], tables: processed.tables || [], formulas: processed.formulas,
      assignedAgents: [], archived: false, archivedAt: null,
    };
    this.docs.set(id, doc);
    doc.chunkCount = this.reindex(doc);
    this.log('uploaded', meta.actor, id, { name: doc.name, status: doc.status, documentNumber: doc.documentNumber, revision: doc.revision });
    return { ok: true, doc };
  }

  reindex(doc) {
    this.chunks = this.chunks.filter((c) => c.docId !== doc.id);
    const cs = chunkDocument(doc).map((c) => ({ ...c, tokens: tokens(c.text), projectId: doc.projectId }));
    this.chunks.push(...cs);
    return cs.length;
  }

  get(id) { return this.docs.get(id) || null; }

  list({ projectId, discipline, docType, status, approvalStatus, query, includeArchived = false, principal } = {}) {
    let out = [...this.docs.values()];
    if (!includeArchived) out = out.filter((d) => !d.archived);
    if (projectId) out = out.filter((d) => d.projectId === projectId);
    if (discipline) out = out.filter((d) => d.discipline === discipline);
    if (docType) out = out.filter((d) => d.docType === docType);
    if (status) out = out.filter((d) => d.status === status);
    if (approvalStatus) out = out.filter((d) => d.approvalStatus === approvalStatus);
    if (principal) out = out.filter((d) => canAccess(d, principal, projectId || d.projectId).ok);
    if (query) {
      const q = tokens(query);
      const hay = (d) => normalize([d.title, d.name, d.documentNumber, d.revision].join(' '));
      out = out.filter((d) => q.every((w) => hay(d).includes(w)));
    }
    return out;
  }

  /** All stored revisions of the same document number in a project, oldest → newest. */
  revisions(docId) {
    const d = this.get(docId); if (!d?.documentNumber) return d ? [d] : [];
    return [...this.docs.values()].filter((x) => x.projectId === d.projectId && x.documentNumber === d.documentNumber)
      .sort((a, b) => revisionOrder(a.revision) - revisionOrder(b.revision) || a.uploadedAt.localeCompare(b.uploadedAt));
  }

  conflicts(projectId) { return findRevisionConflicts(this.list({ projectId, includeArchived: false })); }

  /** Structured diff between two stored documents (any revisions). */
  compare(idA, idB) {
    const a = this.get(idA); const b = this.get(idB);
    if (!a || !b) throw new Error('مستند غير موجود');
    if (a.projectId !== b.projectId) throw new Error('لا تُقارَن مستندات من مشروعين مختلفين.');
    const r = compareDocuments(a, b);
    const warnings = [...r.warnings];
    if (a.documentNumber && b.documentNumber && a.documentNumber !== b.documentNumber) warnings.push({ code: 'different-numbers', message: `رقما المستندين مختلفان («${a.documentNumber}» و«${b.documentNumber}») — قد لا تكون مراجعتين للوثيقة نفسها.` });
    if (a.status !== 'ready' || b.status !== 'ready') warnings.push({ code: 'incomplete-input', message: 'أحد المستندين غير مكتمل القراءة؛ المقارنة قد تكون ناقصة.' });
    return { from: { id: a.id, revision: a.revision, title: a.title }, to: { id: b.id, revision: b.revision, title: b.title }, ...r, warnings };
  }

  // ── human actions (always audited) ───────────────────────────
  setApproval(id, status, actor) {
    if (!APPROVAL.includes(status)) throw new Error('حالة اعتماد غير صالحة');
    const d = this.get(id); if (!d) throw new Error('مستند غير موجود');
    const before = d.approvalStatus; d.approvalStatus = status; this.log('approval-changed', actor, id, { before, after: status });
    return d;
  }
  supersede(id, actor) { return this.setApproval(id, 'superseded', actor); }
  assign(id, agentId, actor) {
    const d = this.get(id); if (!d) throw new Error('مستند غير موجود');
    if (!d.assignedAgents.includes(agentId)) { d.assignedAgents.push(agentId); d.access = { ...d.access, agents: [...new Set([...(d.access.agents || []), agentId])] }; }
    this.log('assigned', actor, id, { agentId }); return d;
  }
  unassign(id, agentId, actor) {
    const d = this.get(id); if (!d) throw new Error('مستند غير موجود');
    d.assignedAgents = d.assignedAgents.filter((a) => a !== agentId);
    d.access = { ...d.access, agents: (d.access.agents || []).filter((a) => a !== agentId) };
    this.log('unassigned', actor, id, { agentId }); return d;
  }
  setMetadata(id, patch, actor) {
    const d = this.get(id); if (!d) throw new Error('مستند غير موجود');
    const allowed = ['title', 'documentNumber', 'revision', 'docType', 'discipline', 'source'];
    const before = {};
    for (const k of allowed) if (k in patch) { before[k] = d[k]; d[k] = patch[k]; d.metadataSource[k] = 'user'; }
    if ('discipline' in patch) d.collection = collectionOf(patch.discipline);
    this.log('metadata-changed', actor, id, { before, after: patch }); return d;
  }
  setAccess(id, access, actor) { const d = this.get(id); if (!d) throw new Error('مستند غير موجود'); const before = d.access; d.access = { restricted: !!access.restricted, agents: access.agents || [], roles: access.roles ?? null }; this.log('access-changed', actor, id, { before, after: d.access }); return d; }
  archive(id, actor) { const d = this.get(id); if (!d) throw new Error('مستند غير موجود'); d.archived = true; d.archivedAt = this.now(); this.log('archived', actor, id); return d; }
  /** Re-run processing with a better engine (e.g. OCR just became available); keeps the same id, logs it. */
  replaceProcessing(id, processed, actor) {
    const d = this.get(id); if (!d) throw new Error('مستند غير موجود');
    Object.assign(d, { status: processed.status, pages: processed.pages, tables: processed.tables, pageCount: processed.pageCount, warnings: processed.warnings, flags: processed.flags });
    d.chunkCount = this.reindex(d); this.log('reprocessed', actor, id, { status: d.status }); return d;
  }

  // ── retrieval ────────────────────────────────────────────────
  /**
   * BM25 over chunks the principal is allowed to read.
   * @param query string
   * @param o { principal, projectId (required), disciplines?, collections?, approvedOnly?, docIds?, limit?, includeDrafts? }
   * @returns { hits: citation[], denied: number, notes: string[] }
   *   denied = chunks that matched but were filtered by permission (count only — no content leaks).
   */
  retrieve(query, { principal, projectId, disciplines, collections, approvedOnly = false, docIds, limit = 6, includeSuperseded = false } = {}) {
    const notes = [];
    if (!projectId) throw new Error('الاسترجاع يتطلب مشروعاً محدداً.');
    if (!principal) throw new Error('الاسترجاع يتطلب هوية الطالب (وكيل/مستخدم).');
    const q = tokens(query);
    if (!q.length) return { hits: [], denied: 0, notes: ['استعلام فارغ'] };

    const pool = this.chunks.filter((c) => c.projectId === projectId);
    const N = pool.length || 1;
    const avg = pool.reduce((s, c) => s + c.tokens.length, 0) / N || 1;
    const df = Object.fromEntries(q.map((w) => [w, pool.reduce((n, c) => n + (c.tokens.includes(w) ? 1 : 0), 0)]));

    const scored = [];
    for (const c of pool) {
      let s = 0;
      for (const w of q) {
        const tf = c.tokens.reduce((n, t) => n + (t === w ? 1 : 0), 0);
        // prefix match for Arabic morphology / partial codes (weak signal)
        const ptf = tf || (w.length >= 4 ? c.tokens.reduce((n, t) => n + (t.startsWith(w) ? 0.4 : 0), 0) : 0);
        if (!ptf) continue;
        const idf = Math.log(1 + (N - (df[w] || 0) + 0.5) / ((df[w] || 0) + 0.5));
        s += idf * ((ptf * (K1 + 1)) / (ptf + K1 * (1 - B + B * (c.tokens.length / avg))));
      }
      if (s > 0) scored.push({ c, s });
    }
    scored.sort((a, b) => b.s - a.s);

    const hits = []; let denied = 0;
    for (const { c, s } of scored) {
      const d = this.docs.get(c.docId);
      if (!d) continue;
      if (docIds && !docIds.includes(d.id)) continue;
      if (disciplines && !disciplines.includes(d.discipline)) continue;
      if (collections && !collections.includes(d.collection)) continue;
      const acc = canAccess(d, principal, projectId);
      if (!acc.ok) { denied++; continue; }
      if (d.approvalStatus === 'superseded' && !includeSuperseded) continue;
      if (approvedOnly && d.approvalStatus !== 'approved') continue;
      hits.push(this.citation(d, c, s));
      if (hits.length >= limit) break;
    }
    if (denied) notes.push(`${denied} مقطع مطابق لم يُعرض لعدم وجود صلاحية.`);
    if (hits.some((h) => h.approvalStatus !== 'approved')) notes.push('بعض النتائج من مستندات غير معتمدة (مسودة/قيد المراجعة/غير معروفة) — لا تُعامَل كمتطلبات معتمدة.');
    if (hits.some((h) => h.readQuality !== 'good')) notes.push('بعض النتائج مصدرها OCR أو قراءة جزئية — راجع الأصل.');
    return { hits, denied, notes };
  }

  /** A citation = everything a finding needs to point at its evidence. Nothing here is generated. */
  citation(d, chunk, score) {
    const method = chunk.method;
    const ocrConf = chunk.confidence;
    const readQuality = method === 'ocr' ? ((ocrConf ?? 0) >= 80 ? 'ocr' : 'ocr-weak') : (d.status === 'ready' ? 'good' : 'partial');
    return {
      docId: d.id, title: d.title, documentNumber: d.documentNumber, revision: d.revision, docType: d.docType, discipline: d.discipline,
      projectId: d.projectId, approvalStatus: d.approvalStatus,
      locator: chunk.locator, locatorText: chunk.locatorText,
      evidence: chunk.text.length > 600 ? `${chunk.text.slice(0, 600)}…` : chunk.text,
      score: +score.toFixed(3), readQuality,
      confidence: readQuality === 'good' ? (d.approvalStatus === 'approved' ? 'high' : 'medium') : readQuality === 'ocr' ? 'medium' : 'low',
      chunkId: chunk.id,
    };
  }

  /** What a human/agent should be told is wrong or missing about the project's library. */
  health(projectId) {
    const docs = this.list({ projectId });
    const issues = [];
    for (const d of docs) {
      if (['failed', 'needs-ocr', 'needs-external-parser', 'unsupported'].includes(d.status)) issues.push({ docId: d.id, code: d.status, severity: 'error', message: `«${d.title}»: ${d.status === 'needs-ocr' ? 'ممسوح ضوئياً ولم يُقرأ' : d.status === 'needs-external-parser' ? 'يحتاج محللاً خارجياً' : d.status === 'unsupported' ? 'نوع غير مدعوم' : 'فشلت المعالجة'}` });
      else if (d.status === 'partial') issues.push({ docId: d.id, code: 'partial', severity: 'warn', message: `«${d.title}»: قُرئ جزئياً (${d.warnings.filter((w) => w.severity !== 'info').length} تنبيه).` });
      if (!d.documentNumber) issues.push({ docId: d.id, code: 'no-number', severity: 'info', message: `«${d.title}»: بلا رقم مستند.` });
      if (!d.revision) issues.push({ docId: d.id, code: 'no-revision', severity: 'info', message: `«${d.title}»: بلا مراجعة.` });
      if (d.flags?.injection?.length) issues.push({ docId: d.id, code: 'injection', severity: 'warn', message: `«${d.title}»: نص يشبه تعليمات موجَّهة للذكاء الاصطناعي.` });
    }
    return { documents: docs.length, issues, conflicts: this.conflicts(projectId) };
  }
}

export { disciplineById, docTypeById };
