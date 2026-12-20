// ─────────────────────────────────────────────────────────────
// Engineering Issue Register + recurring-issue detection (Phase 6 §3, §5).
//  • Classification is AI-ASSISTED (a rule-based suggester here; a model can replace it) but an engineer
//    must confirm / reject / correct it. Unconfirmed classifications are counted and disclosed.
//  • The register NEVER closes an issue by itself — closing needs an explicit human with permission.
//  • Patterns need MIN_OCCURRENCES; below that they are "weak signals". Correlation is never presented as cause.
// ─────────────────────────────────────────────────────────────
import { can } from '../platform/rbac.js';
import { MIN_OCCURRENCES, confidenceFor } from './stats.js';

export const CATEGORIES = {
  'drawing-discrepancy': { ar: 'تعارض/نقص في المخططات', keywords: ['تعارض', 'مخطط', 'discrepan', 'مفقود', 'غير متطابق', 'نقص'] },
  'material-rejection': { ar: 'رفض/عدم مطابقة مواد', keywords: ['مادة', 'مواد', 'material', 'غير مطابق', 'submittal', 'اعتماد مواد'] },
  'boq-error': { ar: 'خطأ في جدول الكميات', keywords: ['boq', 'كميات', 'كمية', 'بند', 'وحدة'] },
  'rfi-repeat': { ar: 'استفسارات متكررة', keywords: ['rfi', 'استفسار', 'استيضاح'] },
  coordination: { ar: 'تنسيق بين التخصصات', keywords: ['تنسيق', 'clash', 'تصادم', 'coordination'] },
  'document-control': { ar: 'ضبط الوثائق/المراجعات', keywords: ['مراجعة', 'revision', 'ترقيم', 'رقم المستند', 'وثيقة'] },
  schedule: { ar: 'تأخير جدول زمني', keywords: ['تأخير', 'جدول', 'schedule', 'delay'] },
  cost: { ar: 'انحراف تكلفة', keywords: ['تكلفة', 'سعر', 'cost', 'انحراف ميزانية', 'ميزانية'] },
  other: { ar: 'أخرى', keywords: [] },
};
export const SEVERITIES = ['low', 'medium', 'high', 'critical'];
export const STATUSES = ['open', 'in-progress', 'resolved', 'closed'];
const CORRECTIVE = {
  'drawing-discrepancy': 'قائمة فحص إلزامية للمخططات قبل التقديم + مراجعة نظير',
  'material-rejection': 'قائمة وثائق إلزامية لطلب اعتماد المواد قبل الإرسال',
  'boq-error': 'مراجعة مستقلة للكميات والوحدات قبل الإصدار',
  'rfi-repeat': 'إضافة الإجابات المتكررة إلى دليل المشروع',
  coordination: 'اجتماع تنسيق دوري بين التخصصات قبل كل إصدار',
  'document-control': 'تشديد ضوابط الترقيم والمراجعات',
  schedule: 'مراجعة افتراضات المدد والاعتماديات مع التخطيط',
  cost: 'مراجعة الأسعار المرجعية وحدود التغيير',
  other: 'مراجعة يدوية لتحديد الإجراء',
};

/** Rule-based suggestion. Returns { category, confidence:'low'|'medium', matched:[…] } — never 'high': a human decides. */
export function suggestCategory(text) {
  const t = String(text || '').toLowerCase(); let best = { category: 'other', hits: 0, matched: [] };
  for (const [id, c] of Object.entries(CATEGORIES)) { const m = c.keywords.filter((k) => t.includes(k.toLowerCase())); if (m.length > best.hits) best = { category: id, hits: m.length, matched: m }; }
  return { category: best.category, confidence: best.hits >= 2 ? 'medium' : 'low', matched: best.matched };
}

export class IssueRegister {
  constructor({ now = () => Date.now() } = {}) { this.now = now; this.issues = new Map(); this.seq = 0; this.audit = []; }
  log(action, by, id, detail = null) { this.audit.push(Object.freeze({ at: this.now(), action, by, id, detail })); }

  add({ projectId, discipline, description, docRef = null, revision = null, severity = 'medium', previousResolution = null, source = 'agent' }) {
    if (!projectId || !discipline || !description?.trim()) throw new Error('المشروع والتخصص والوصف مطلوبة');
    if (!SEVERITIES.includes(severity)) throw new Error('درجة خطورة غير صالحة');
    const s = suggestCategory(description);
    const issue = { id: `ISS-${String(++this.seq).padStart(4, '0')}`, projectId, discipline, description: description.trim(), docRef, revision, severity, status: 'open', createdAt: this.now(), previousResolution, source,
      classification: { category: s.category, by: 'ai', confirmed: false, rejected: false, confidence: s.confidence } };
    this.issues.set(issue.id, issue); this.log('created', source, issue.id); return issue;
  }
  get(id) { return this.issues.get(id) || null; }
  list(f = {}) { return [...this.issues.values()].filter((i) => (!f.projectId || i.projectId === f.projectId) && (!f.discipline || i.discipline === f.discipline) && (!f.status || i.status === f.status)); }

  /** A human confirms, rejects (→ 'other', unconfirmed) or corrects the AI classification. */
  review(id, user, { action, category }) {
    const i = this.get(id); if (!i) throw new Error('بلا');
    const r = can(user, 'issue.classify', { projectId: i.projectId }); if (!r.ok) { const e = new Error(`غير مصرَّح (${r.reason})`); e.code = 'forbidden'; throw e; }
    if (action === 'confirm') i.classification = { ...i.classification, confirmed: true, by: user.id };
    else if (action === 'reject') i.classification = { ...i.classification, rejected: true, confirmed: false, by: user.id };
    else if (action === 'correct') { if (!CATEGORIES[category]) throw new Error('فئة غير معروفة'); i.classification = { category, by: user.id, confirmed: true, rejected: false, confidence: 'human' }; }
    else throw new Error('إجراء غير معروف');
    this.log(`classification-${action}`, user.id, id, { category: i.classification.category }); return i;
  }

  /** Closing is a human decision; an agent (or a role without permission) cannot close. */
  close(id, user, note) {
    const i = this.get(id); if (!i) throw new Error('بلا');
    const r = can(user, 'issue.close', { projectId: i.projectId });
    if (!r.ok) { const e = new Error(`لا يمكن إغلاق المسألة (${r.reason})`); e.code = 'forbidden'; throw e; }
    if (!note?.trim()) throw new Error('سبب الإغلاق مطلوب');
    i.status = 'closed'; i.closedBy = user.id; i.closeNote = note.trim(); this.log('closed', user.id, id, { note }); return i;
  }
}

/**
 * Group by category+discipline across the issues the caller is ALLOWED to see (filter beforehand).
 * Returns { patterns, weakSignals, caveats }.
 */
export function detectPatterns(issues, { minOccurrences = MIN_OCCURRENCES } = {}) {
  const usable = issues.filter((i) => !i.classification.rejected);
  const groups = new Map();
  for (const i of usable) { const k = `${i.classification.category}|${i.discipline}`; (groups.get(k) || groups.set(k, []).get(k)).push(i); }
  const rows = [...groups.entries()].map(([k, list]) => {
    const [category, discipline] = k.split('|'); const dates = list.map((x) => x.createdAt);
    const confirmed = list.filter((x) => x.classification.confirmed).length;
    return {
      category, categoryAr: CATEGORIES[category]?.ar || category, discipline, occurrences: list.length,
      projects: [...new Set(list.map((x) => x.projectId))], dateRange: { from: Math.min(...dates), to: Math.max(...dates) },
      sources: list.map((x) => ({ id: x.id, docRef: x.docRef, revision: x.revision })),
      confirmedShare: { confirmed, of: list.length },
      confidence: confidenceFor(list.length), statisticallyMeaningful: list.length >= minOccurrences * 2 && list.length >= 8,
      suggestedAction: CORRECTIVE[category],
      note: 'ارتباط تكراري لا يثبت سبباً؛ الإجراء المقترح فرضية للمراجعة البشرية.',
    };
  }).sort((a, b) => b.occurrences - a.occurrences);
  return {
    patterns: rows.filter((r) => r.occurrences >= minOccurrences),
    weakSignals: rows.filter((r) => r.occurrences < minOccurrences).map((r) => ({ ...r, reason: `أقل من ${minOccurrences} حالات: عينة لا تكفي لوصفها نمطاً` })),
    caveats: [...(usable.some((i) => !i.classification.confirmed) ? ['بعض التصنيفات آلية ولم يؤكدها مهندس'] : []), ...(usable.length < 8 ? ['العينة الكلية صغيرة؛ لا دلالة إحصائية'] : [])],
  };
}
