// ─────────────────────────────────────────────────────────────
// Knowledge base interface — one base per discipline (config/knowledge.js).
//
// STATUS: interface + an in-memory implementation only. No agent queries a
// knowledge base yet (the `search-knowledge-base` tool is "planned"), and every
// base is empty. This file fixes the CONTRACT so ingestion and retrieval can be
// added later (Supabase tables + pgvector, or a search service) without
// touching agents, the engine or the UI.
//
// Rules the contract enforces:
//   * every document carries the metadata in documentMetadataFields
//     (title, documentNumber, revision, discipline, project, source, approvalStatus);
//   * nothing is invented: `search` returns only what was ingested, each hit with
//     the document id and a locator (page/section) so a finding can cite it;
//   * `contentAvailable` is false for metadata-only entries — an agent must not
//     claim it reviewed such a document.
// ─────────────────────────────────────────────────────────────
import { documentMetadataFields, approvalStatuses, knowledgeBases } from '../config/knowledge.js';

/** @returns {string[]} problems; empty array when the metadata is valid */
export function validateMetadata(meta) {
  const problems = [];
  documentMetadataFields.forEach((f) => {
    if (meta?.[f] === undefined || meta?.[f] === null || String(meta[f]).trim() === '') problems.push(`الحقل «${f}» مطلوب`);
  });
  if (meta?.approvalStatus && !approvalStatuses.includes(meta.approvalStatus)) problems.push(`approvalStatus غير صالح: ${meta.approvalStatus}`);
  return problems;
}

/**
 * Contract. Implementations: InMemoryKnowledgeBase (tests / demos),
 * SupabaseKnowledgeBase (TODO — src/knowledge/supabase.js).
 */
export class KnowledgeBase {
  /** @param {string} id one of config/knowledge.js ids, e.g. 'kb.structural' */
  constructor(id) {
    if (!knowledgeBases.some((k) => k.id === id)) throw new Error(`قاعدة معرفة غير معروفة: ${id}`);
    this.id = id;
  }
  /** Add a document. `doc` = { metadata, chunks:[{ text, locator }] } — chunks may be empty (metadata-only). @returns {{ id }} */
  // eslint-disable-next-line no-unused-vars
  async ingest(doc) { throw new Error('ingest() not implemented'); }
  /** @returns {Promise<Array<{ docId, title, documentNumber, revision, approvalStatus, locator, text, score }>>} */
  // eslint-disable-next-line no-unused-vars
  async search(query, { limit = 5 } = {}) { throw new Error('search() not implemented'); }
  /** @returns {Promise<object|null>} metadata of one document */
  // eslint-disable-next-line no-unused-vars
  async get(docId) { throw new Error('get() not implemented'); }
  /** @returns {Promise<object[]>} metadata of all documents */
  async list() { throw new Error('list() not implemented'); }
}

const norm = (s) => String(s || '').toLowerCase();

/** Simple keyword match — enough to exercise the contract; NOT a semantic search. */
export class InMemoryKnowledgeBase extends KnowledgeBase {
  constructor(id) { super(id); this.docs = new Map(); this.seq = 0; }

  async ingest(doc) {
    const problems = validateMetadata(doc?.metadata);
    if (problems.length) throw Object.assign(new Error(`بيانات وصفية ناقصة: ${problems.join('؛ ')}`), { problems });
    const id = `${this.id}#${++this.seq}`;
    this.docs.set(id, { id, metadata: { ...doc.metadata }, chunks: (doc.chunks || []).map((c) => ({ text: String(c.text || ''), locator: String(c.locator || 'غير محدد') })) });
    return { id };
  }

  async search(query, { limit = 5 } = {}) {
    const words = norm(query).split(/\s+/).filter((w) => w.length > 1);
    const hits = [];
    for (const d of this.docs.values()) {
      for (const c of d.chunks) {
        const text = norm(c.text);
        const score = words.filter((w) => text.includes(w)).length;
        if (score) hits.push({ docId: d.id, title: d.metadata.title, documentNumber: d.metadata.documentNumber, revision: d.metadata.revision, approvalStatus: d.metadata.approvalStatus, locator: c.locator, text: c.text, score });
      }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  async get(docId) { const d = this.docs.get(docId); return d ? { ...d.metadata, id: d.id, contentAvailable: d.chunks.length > 0 } : null; }
  async list() { return [...this.docs.values()].map((d) => ({ ...d.metadata, id: d.id, contentAvailable: d.chunks.length > 0 })); }
}
