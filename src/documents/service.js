// ─────────────────────────────────────────────────────────────
// LibraryService — the reactive layer the UI talks to. Wraps DocumentStore, runs the
// processing pipeline (one file at a time, with visible status) and keeps the original
// bytes for preview/reprocessing for THIS SESSION ONLY.
//
// STORAGE STATUS: in-memory. Reloading the page clears the library. Persistent private
// storage (Supabase Storage + tables, signed URLs) is Phase 5 — until then nothing here
// is saved anywhere, and the UI says so.
// ─────────────────────────────────────────────────────────────
import { DocumentStore } from './store.js';
import { processFile } from './pipeline.js';
import { LIMITS, extOf, FILE_TYPES } from './types.js';

export class LibraryService {
  /** @param o { ocr?: engine|null, knownProjectCodes?: string[], makeUrl?: (bytes, name) => string } */
  constructor({ ocr = null, knownProjectCodes = [], makeUrl = null } = {}) {
    this.store = new DocumentStore();
    this.ocr = ocr; this.knownProjectCodes = knownProjectCodes; this.makeUrl = makeUrl;
    this.bytes = new Map(); this.urls = new Map();
    this.jobs = []; // { id, name, status: 'queued'|'processing'|'done'|'rejected'|'failed', message }
    this.listeners = new Set(); this.snapshot = this.build(); this.queue = Promise.resolve(); this.jobSeq = 0;
  }

  build() { return { version: (this.snapshot?.version || 0) + 1, docs: this.store.list({ includeArchived: true }), jobs: [...this.jobs], audit: [...this.store.audit] }; }
  emit() { this.snapshot = this.build(); this.listeners.forEach((l) => l()); }
  subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getSnapshot = () => this.snapshot;

  setOcrEnabled(on, factory) { this.ocr = on ? (this.ocr || factory?.() || null) : null; this.emit(); }

  /** Queue files. Returns a promise resolved when all are processed. */
  upload(files, meta) {
    const batch = [...files].map((f) => {
      const job = { id: `J${++this.jobSeq}`, name: f.name, status: 'queued', message: '' };
      this.jobs.push(job);
      return { f, job };
    });
    this.emit();
    const run = batch.map(({ f, job }) => (this.queue = this.queue.then(() => this.processOne(f, job, meta))));
    return Promise.all(run);
  }

  async processOne(file, job, meta) {
    const patch = (p) => { Object.assign(job, p); this.emit(); };
    try {
      const ext = extOf(file.name);
      if (!FILE_TYPES[ext]) return patch({ status: 'rejected', message: `نوع الملف .${ext || '؟'} غير مدعوم` });
      if (file.size > LIMITS.maxBytes) return patch({ status: 'rejected', message: 'الملف أكبر من الحد المسموح (50 ميجابايت)' });
      patch({ status: 'processing' });
      const bytes = new Uint8Array(await file.arrayBuffer());
      const processed = await processFile({ name: file.name, bytes, mime: file.type }, { ocr: this.ocr, knownProjectCodes: this.knownProjectCodes });
      const r = this.store.add(processed, meta);
      if (!r.ok) return patch({ status: 'rejected', message: r.message });
      this.bytes.set(r.doc.id, { bytes, name: file.name, type: file.type });
      patch({ status: 'done', message: r.doc.status, docId: r.doc.id });
    } catch (e) {
      patch({ status: 'failed', message: e.message || 'فشلت المعالجة' });
    }
  }

  /** Object URL for previewing the original file (images/PDF). Revoked on dispose. */
  previewUrl(docId) {
    if (this.urls.has(docId)) return this.urls.get(docId);
    const b = this.bytes.get(docId);
    if (!b || !this.makeUrl) return null;
    const url = this.makeUrl(b.bytes, b.type || 'application/octet-stream');
    this.urls.set(docId, url); return url;
  }

  /** Re-run processing for a document (e.g. after enabling OCR). Same id, audited. */
  async reprocess(docId, actor) {
    const b = this.bytes.get(docId); if (!b) throw new Error('الملف الأصلي غير متاح في هذه الجلسة');
    const processed = await processFile({ name: b.name, bytes: b.bytes }, { ocr: this.ocr, knownProjectCodes: this.knownProjectCodes });
    this.store.replaceProcessing(docId, processed, actor); this.emit();
  }

  /** Any store mutation made by the UI goes through here so subscribers re-render. */
  act(fn) { const r = fn(this.store); this.emit(); return r; }
  dismissJob(id) { this.jobs = this.jobs.filter((j) => j.id !== id); this.emit(); }
}
