// ─────────────────────────────────────────────────────────────
// Engineering Knowledge Intelligence (Phase 6 §2): search over APPROVED knowledge only, on top of the Phase-3
// DocumentStore (so project isolation, permissions, citations and revisions are reused, not duplicated).
// Answers carry document number, revision, locator, evidence, project context, confidence and limitations.
// Rejected / draft / superseded / archived / deactivated documents are never "knowledge".
// Project-specific requirements and general lessons are returned in separate buckets.
// ─────────────────────────────────────────────────────────────
export class KnowledgeIntelligence {
  constructor(store, lessons = null) { this.store = store; this.lessons = lessons; this.deactivated = new Set(); this.audit = []; this.searches = new Map(); }
  log(action, by, id, detail = null) { this.audit.push(Object.freeze({ at: Date.now(), action, by, id, detail })); }

  /** A knowledge record is an approved, current, active document. */
  isKnowledge(doc) { return doc && doc.approvalStatus === 'approved' && !doc.archived && !this.deactivated.has(doc.id); }
  records(projectId) { return this.store.list({ projectId }).filter((d) => this.isKnowledge(d)); }

  deactivate(docId, user, reason) { if (!reason) throw new Error('السبب مطلوب'); this.deactivated.add(docId); this.log('deactivated', user.id, docId, { reason }); }
  reactivate(docId, user) { this.deactivated.delete(docId); this.log('reactivated', user.id, docId); }

  search(query, { principal, projectId, disciplines, limit = 6 } = {}) {
    const key = String(query).trim().toLowerCase(); if (key) this.searches.set(key, (this.searches.get(key) || 0) + 1);
    const r = this.store.retrieve(query, { principal, projectId, disciplines, approvedOnly: true, limit: limit * 2 });
    const hits = r.hits.filter((h) => this.isKnowledge(this.store.get(h.docId))).slice(0, limit); // each hit IS a citation (Phase 3)
    const read = hits.filter((h) => h.readQuality === 'good').length;
    const projectSpecific = hits.map((h) => ({ citation: h, context: { projectId, scope: 'project-specific' } }));
    const general = this.lessons ? this.lessons.search({ q: query, allowedProjects: [projectId] }).map((l) => ({ id: l.id, scope: 'lesson-learned', issue: l.issue, resolution: l.resolution, discipline: l.discipline, projectId: l.projectId })) : [];
    return {
      hits: projectSpecific, lessons: general, denied: r.denied,
      confidence: !hits.length ? 'none' : read === hits.length ? 'medium' : 'low',
      limitations: [...(!hits.length ? ['لا مصادر معتمدة مطابقة'] : []), ...(read < hits.length ? ['بعض المصادر OCR أو جزئية'] : []), 'النتيجة بحث نصي (BM25) وليست فهماً دلالياً؛ تحقق من النص الأصلي'],
      note: 'المعرفة العامة (الدروس) منفصلة عن متطلبات المشروع المحددة.',
    };
  }

  /** Most-referenced docs, frequent topics, and gaps (collections with no approved record) — from real counts. */
  stats(projectId, disciplines) {
    const recs = this.records(projectId); const byDisc = {}; recs.forEach((d) => { byDisc[d.discipline] = (byDisc[d.discipline] || 0) + 1; });
    return { approvedRecords: recs.length, byDiscipline: byDisc, gaps: (disciplines || []).filter((d) => !byDisc[d]), topSearches: [...this.searches.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([q, n]) => ({ q, n })) };
  }
}
