// ─────────────────────────────────────────────────────────────
// Engineering Risk Register (Phase 6 §6). The AI may SUGGEST a level; an authorized employee must CONFIRM it.
// Evidence is mandatory. The register never labels a project "safe" or "unsafe".
// ─────────────────────────────────────────────────────────────
import { can } from '../platform/rbac.js';

export const RISK_CATEGORIES = ['technical', 'design-coordination', 'material-compliance', 'cost', 'schedule', 'procurement', 'contractual', 'document-control', 'quality'];
export const LEVELS = ['low', 'medium', 'high', 'critical'];
const S = { low: 1, medium: 2, high: 3 };
/** likelihood × impact → level (impact may be 'critical'→ treated as high with a floor of 'high') */
export function matrixLevel(likelihood, impact) {
  if (!S[likelihood] || !(S[impact] || impact === 'critical')) return null;
  if (impact === 'critical') return likelihood === 'low' ? 'high' : 'critical';
  const p = S[likelihood] * S[impact];
  return p >= 9 ? 'critical' : p >= 6 ? 'high' : p >= 3 ? 'medium' : 'low';
}

export class RiskRegister {
  constructor({ now = () => Date.now() } = {}) { this.now = now; this.risks = new Map(); this.seq = 0; }

  /** AI/employee suggestion. Level stays UNCONFIRMED. */
  suggest({ projectId, description, category, evidence = [], impact, likelihood, mitigation = '', source = 'ai' }) {
    if (!RISK_CATEGORIES.includes(category)) throw new Error('فئة مخاطر غير صالحة');
    if (!projectId || !description?.trim()) throw new Error('المشروع والوصف مطلوبان');
    if (!Array.isArray(evidence) || !evidence.length) throw new Error('الدليل إلزامي: لا مخاطر بلا مصدر');
    const r = { id: `RSK-${String(++this.seq).padStart(4, '0')}`, projectId, description: description.trim(), category, evidence, impact, likelihood, suggestedLevel: matrixLevel(likelihood, impact), level: null, confirmedBy: null,
      mitigation, owner: null, dueDate: null, status: 'proposed', source, history: [{ at: this.now(), by: source, action: 'suggested' }] };
    this.risks.set(r.id, r); return r;
  }
  get(id) { return this.risks.get(id) || null; }

  confirm(id, user, { level, owner, dueDate, mitigation }) {
    const r = this.get(id); if (!r) throw new Error('غير موجود');
    const c = can(user, 'risk.confirm', { projectId: r.projectId }); if (!c.ok) { const e = new Error(`غير مصرَّح (${c.reason})`); e.code = 'forbidden'; throw e; }
    if (!LEVELS.includes(level)) throw new Error('مستوى غير صالح');
    if (!owner) throw new Error('المسؤول مطلوب'); if (!dueDate) throw new Error('تاريخ الاستحقاق مطلوب');
    Object.assign(r, { level, owner, dueDate, mitigation: mitigation ?? r.mitigation, confirmedBy: user.id, status: 'open' });
    r.history.push({ at: this.now(), by: user.id, action: 'confirmed', detail: { level, differsFromSuggestion: level !== r.suggestedLevel } }); return r;
  }
  update(id, user, status) {
    const r = this.get(id); const c = can(user, 'risk.confirm', { projectId: r.projectId }); if (!c.ok) { const e = new Error('غير مصرَّح'); e.code = 'forbidden'; throw e; }
    if (!['open', 'mitigating', 'closed'].includes(status)) throw new Error('حالة غير صالحة');
    if (r.status === 'proposed') throw new Error('أكّد المخاطرة أولاً');
    r.status = status; r.history.push({ at: this.now(), by: user.id, action: `status:${status}` }); return r;
  }
  list(f = {}) { return [...this.risks.values()].filter((r) => (!f.projectId || r.projectId === f.projectId) && (!f.level || r.level === f.level) && (!f.status || r.status === f.status)); }

  /** Counts only. It deliberately has no "safe/unsafe" field. */
  summary(projectId) {
    const l = this.list({ projectId }); const by = Object.fromEntries(LEVELS.map((x) => [x, l.filter((r) => r.level === x && r.status !== 'closed').length]));
    return { confirmed: by, unconfirmedSuggestions: l.filter((r) => r.status === 'proposed').length, overdue: l.filter((r) => r.status !== 'closed' && r.dueDate && Date.parse(r.dueDate) < this.now()).length,
      disclaimer: 'سجل المخاطر لا يحكم بأن المشروع آمن أو غير آمن؛ هو قائمة مخاطر مرصودة تحتاج قراراً بشرياً.' };
  }
}
