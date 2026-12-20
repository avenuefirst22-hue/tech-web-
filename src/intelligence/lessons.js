// ─────────────────────────────────────────────────────────────
// Lessons Learned (Phase 6 §11): DRAFT → SUBMITTED → REVIEW → APPROVED → INDEXED.
// Only APPROVED lessons can enter the shared knowledge base; authors cannot approve their own;
// author and reviewer history is preserved. Search returns INDEXED lessons only.
// ─────────────────────────────────────────────────────────────
import { can } from '../platform/rbac.js';

export const LESSON_STATES = ['DRAFT', 'SUBMITTED', 'REVIEW', 'APPROVED', 'INDEXED'];
const NEXT = { DRAFT: ['SUBMITTED'], SUBMITTED: ['REVIEW'], REVIEW: ['APPROVED', 'DRAFT'], APPROVED: ['INDEXED'], INDEXED: [] };
const need = (c, label) => { if (!c) throw new Error(`${label} مطلوب`); };

export class LessonsLearned {
  constructor({ now = () => Date.now() } = {}) { this.now = now; this.items = new Map(); this.seq = 0; }
  create(user, f) {
    for (const k of ['projectId', 'discipline', 'issue', 'rootCause', 'resolution', 'prevention']) need(f[k]?.toString().trim(), k);
    const l = { id: `LL-${String(++this.seq).padStart(4, '0')}`, ...f, projectType: f.projectType || null, relatedDocs: f.relatedDocs || [], state: 'DRAFT', author: user.id, reviewers: [], history: [{ at: this.now(), by: user.id, to: 'DRAFT' }] };
    this.items.set(l.id, l); return l;
  }
  move(id, user, to, { note } = {}) {
    const l = this.items.get(id); if (!l) throw new Error('غير موجود');
    if (!NEXT[l.state].includes(to)) throw new Error(`انتقال غير مسموح: ${l.state} ← ${to}`);
    if (['APPROVED', 'INDEXED'].includes(to) || (l.state === 'SUBMITTED' && to === 'REVIEW') || (l.state === 'REVIEW' && to === 'DRAFT')) {
      const c = can(user, 'lesson.review', { projectId: l.projectId }); if (!c.ok) { const e = new Error(`غير مصرَّح (${c.reason})`); e.code = 'forbidden'; throw e; }
      if (to === 'APPROVED' && user.id === l.author) throw new Error('لا يعتمد المؤلف درسه بنفسه');
    } else if (user.id !== l.author) { const e = new Error('المؤلف وحده يقدّم المسودة'); e.code = 'forbidden'; throw e; }
    if (l.state === 'REVIEW' && !l.reviewers.includes(user.id)) l.reviewers.push(user.id);
    l.state = to; l.history.push({ at: this.now(), by: user.id, to, note: note || null }); return l;
  }
  get(id) { return this.items.get(id) || null; }
  /** Shared knowledge: INDEXED only. `allowedProjects` filters by access (null = no restriction check, for admins of tests). */
  search({ q = '', discipline, projectType, category, allowedProjects = null } = {}) {
    const t = q.toLowerCase().split(/\s+/).filter(Boolean);
    return [...this.items.values()].filter((l) => l.state === 'INDEXED' && (!allowedProjects || allowedProjects.includes(l.projectId)) && (!discipline || l.discipline === discipline) && (!projectType || l.projectType === projectType) && (!category || l.category === category)
      && t.every((w) => `${l.issue} ${l.rootCause} ${l.resolution} ${l.prevention}`.toLowerCase().includes(w)));
  }
}
