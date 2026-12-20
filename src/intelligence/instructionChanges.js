// ─────────────────────────────────────────────────────────────
// Proposed agent-instruction change workflow (Phase 6 §4).
//   DETECTED → PROPOSED → APPROVED → STAGING_TESTED → DEPLOY_AUTHORIZED → DEPLOYED   (REJECTED at any step)
// Production instructions are NEVER modified here: `deploy` calls the `apply` function the CALLER supplies
// (e.g. a PR to src/agents/<id>/instructions.md) only after every earlier step is recorded. No agent may take any step.
// ─────────────────────────────────────────────────────────────
import { can } from '../platform/rbac.js';

export const STEPS = ['DETECTED', 'PROPOSED', 'APPROVED', 'STAGING_TESTED', 'DEPLOY_AUTHORIZED', 'DEPLOYED'];
const forbid = (r) => { const e = new Error(`غير مصرَّح (${r})`); e.code = 'forbidden'; return e; };

export class InstructionChanges {
  constructor({ now = () => Date.now() } = {}) { this.now = now; this.items = new Map(); this.seq = 0; this.audit = []; }
  log(action, by, id, detail = null) { this.audit.push(Object.freeze({ at: this.now(), action, by, id, detail })); }

  detect({ agentId, issue, evidence }) {
    if (!agentId || !issue || !evidence?.length) throw new Error('الوكيل والمشكلة والدليل مطلوبة');
    const c = { id: `INS-${String(++this.seq).padStart(3, '0')}`, agentId, issue, evidence, step: 'DETECTED', before: null, after: null, stagingResult: null, history: [] };
    this.items.set(c.id, c); this.log('detected', 'system', c.id); return c;
  }
  get(id) { return this.items.get(id) || null; }
  must(id, step) { const c = this.get(id); if (!c) throw new Error('غير موجود'); if (c.step !== step) throw new Error(`الخطوة الحالية ${c.step}، المطلوب ${step}`); return c; }

  propose(id, user, { before, after }) { // anyone human may draft the text; it changes nothing
    const c = this.must(id, 'DETECTED'); if (!user || user.kind === 'agent') throw forbid('agent');
    if (!before || !after || before === after) throw new Error('النص قبل/بعد مطلوبان ويجب أن يختلفا');
    Object.assign(c, { before, after, step: 'PROPOSED' }); c.history.push({ at: this.now(), by: user.id, step: 'PROPOSED' }); this.log('proposed', user.id, id); return c;
  }
  approve(id, user, approve = true) {
    const c = this.must(id, 'PROPOSED'); const r = can(user, 'instruction.approve'); if (!r.ok) throw forbid(r.reason);
    if (!approve) { c.step = 'REJECTED'; this.log('rejected', user.id, id); return c; }
    c.step = 'APPROVED'; c.history.push({ at: this.now(), by: user.id, step: 'APPROVED' }); this.log('approved', user.id, id); return c;
  }
  /** result comes from a staging run (e.g. npm test + sample tasks in a staging env); must be explicit and passing. */
  recordStaging(id, user, { passed, summary }) {
    const c = this.must(id, 'APPROVED'); const r = can(user, 'instruction.approve'); if (!r.ok) throw forbid(r.reason);
    if (typeof passed !== 'boolean' || !summary) throw new Error('نتيجة الاختبار (passed + summary) مطلوبة');
    c.stagingResult = { passed, summary, by: user.id, at: this.now() };
    c.step = passed ? 'STAGING_TESTED' : 'REJECTED'; this.log(passed ? 'staging-passed' : 'staging-failed', user.id, id); return c;
  }
  authorizeDeploy(id, user) {
    const c = this.must(id, 'STAGING_TESTED'); const r = can(user, 'instruction.deploy'); if (!r.ok) throw forbid(r.reason);
    c.step = 'DEPLOY_AUTHORIZED'; this.log('deploy-authorized', user.id, id); return c;
  }
  /** `apply(change)` is supplied by the caller and is the ONLY place that touches real instructions. */
  async deploy(id, user, apply) {
    const c = this.must(id, 'DEPLOY_AUTHORIZED'); const r = can(user, 'instruction.deploy'); if (!r.ok) throw forbid(r.reason);
    if (typeof apply !== 'function') throw new Error('لا دالة تطبيق: لم يُطبَّق أي تغيير');
    await apply({ agentId: c.agentId, before: c.before, after: c.after });
    c.step = 'DEPLOYED'; this.log('deployed', user.id, id); return c;
  }
}
