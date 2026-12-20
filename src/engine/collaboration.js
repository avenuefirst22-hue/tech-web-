// ─────────────────────────────────────────────────────────────
// Controlled agent-to-agent communication.
//
// Agents may: ask another agent for information, share a finding, flag a
// conflict, ask for clarification, or escalate. Every request goes through a
// CollaborationBroker, which enforces:
//   * both agents must be part of the task (no cold-calling the whole office);
//   * no self-requests, empty questions or unknown kinds;
//   * the same question between the same agents is never asked twice;
//   * at most `maxPerPair` messages between any two agents (ping-pong guard);
//   * at most `maxMessages` per task and `maxRounds` request→follow-up rounds.
// Anything refused for budget/loop reasons, or left unresolved, becomes an
// ESCALATION to the Technical Supervisor — it is never silently dropped and
// never retried forever. The engine logs every message (src/engine/WorkflowEngine.js).
// ─────────────────────────────────────────────────────────────
import { collaboration as defaults } from '../config/workflow.js';

export const KINDS = ['info', 'clarification', 'conflict', 'share'];
export const KIND_LABEL = { info: 'طلب معلومة', clarification: 'طلب توضيح', conflict: 'تعارض', share: 'مشاركة نتيجة' };

const norm = (s) => String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

export class CollaborationBroker {
  /** @param {{ allowed:Set<string>|string[], maxRounds?, maxMessages?, maxPerPair?, maxQuestionChars? }} opts */
  constructor({ allowed, ...limits }) {
    this.allowed = new Set(allowed);
    this.limits = { ...defaults, ...limits };
    this.messages = [];
    this.escalations = [];
    this.asked = new Set();      // from|to|question
    this.pairCount = new Map();  // unordered pair → messages
  }

  get maxRounds() { return this.limits.maxRounds; }

  /** Validate a request. Does not record it. @returns {{ok:true}|{ok:false,code:string,reason:string,escalate:boolean}} */
  submit(req, round = 1) {
    const q = norm(req?.question);
    const refuse = (code, reason, escalate = false) => ({ ok: false, code, reason, escalate });
    if (!req || !KINDS.includes(req.kind)) return refuse('bad-kind', 'نوع الطلب غير معروف');
    if (!this.allowed.has(req.from) || !this.allowed.has(req.to)) return refuse('not-allowed', 'أحد الطرفين ليس ضمن المهمة');
    if (req.from === req.to) return refuse('self', 'لا يمكن للوكيل مخاطبة نفسه');
    if (!q) return refuse('empty', 'سؤال فارغ');
    if (req.question.length > this.limits.maxQuestionChars) return refuse('too-long', 'السؤال أطول من المسموح');
    if (round > this.limits.maxRounds) return refuse('rounds', 'تجاوز عدد جولات التعاون المسموحة', true);
    if (this.messages.length >= this.limits.maxMessages) return refuse('budget', 'تجاوز عدد رسائل التعاون المسموح للمهمة', true);
    if (this.asked.has(`${req.from}|${req.to}|${q}`)) return refuse('duplicate', 'سؤال مكرر سبق طرحه');
    const pair = [req.from, req.to].sort().join('|');
    if ((this.pairCount.get(pair) || 0) >= this.limits.maxPerPair) return refuse('pair-limit', 'تجاوز عدد الرسائل بين هذين الوكيلين (منع التكرار)', true);
    return { ok: true };
  }

  /** Record an accepted request as a message (answered/shared/escalated later by the caller). */
  accept(req, round) {
    const pair = [req.from, req.to].sort().join('|');
    this.asked.add(`${req.from}|${req.to}|${norm(req.question)}`);
    this.pairCount.set(pair, (this.pairCount.get(pair) || 0) + 1);
    const msg = { id: this.messages.length + 1, round, ts: Date.now(), status: 'pending', ...req };
    this.messages.push(msg);
    return msg;
  }

  resolve(msg, patch) { Object.assign(msg, patch); return msg; }

  /** Hand an unresolved issue to the supervisor. */
  escalate(req, reason, extra = {}) {
    const e = { id: this.escalations.length + 1, ts: Date.now(), from: req.from, to: req.to, kind: req.kind, question: req.question, reason, ...extra };
    this.escalations.push(e);
    return e;
  }
}
