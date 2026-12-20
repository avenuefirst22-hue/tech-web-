// ─────────────────────────────────────────────────────────────
// WorkflowEngine — event-driven runner for the fixed workflow (workflow.js).
//
// * Owns ALL state. The 3D scene and the React UI only read getState() and
//   call the public actions (createTask / approve / requestRevision /
//   reject / chat / requestReview / setSpeed).
// * Delegates the actual "work" of every stage to an Executor
//   (SimulatedExecutor / RoutingExecutor / ClaudeExecutor — same contract).
// * The Chief plans every request first (orchestrator.js): disciplines,
//   missing information, permission check. Agents may ask each other
//   questions during the collaboration stage, but only through the
//   CollaborationBroker (collaboration.js): budgets, no repeats, escalation
//   to the supervisor. Nothing here can approve or issue without a human.
// * Time goes through SimClock so the 1×/2×/4× control affects everything.
// * State is updated immutably; subscribers are notified once per microtask.
// ─────────────────────────────────────────────────────────────
import { agents } from '../config/agents.js';
import { stages as stageDefs, revisionTarget, maxRevisionLoops } from '../config/workflow.js';
import { clients, projects, priorities, seedDocuments } from '../config/demo.js';
import { SimClock } from './clock.js';
import { agentById, roomById, locationPoint } from './layout.js';
import { travelMs } from './navigation.js';
import { serviceById, actorIdsFor, participantIdsFor } from './resolve.js';
import { buildDeliverable, formatDocNo, revLetter } from './documents.js';
import { mentionedAgents } from './addressing.js';
import { planTask, effectiveService } from './orchestrator.js';
import { CollaborationBroker, KIND_LABEL } from './collaboration.js';
import { canPerform, capabilityFor } from '../agents/permissions.js';
import { evaluateGates, inputBlocker } from './qualityGates.js';
import { lifecycleOf } from './lifecycle.js';
import { brand } from '../config/brand.js';

const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
const clientById = byId(clients);
const projectById = byId(projects);
const priorityById = byId(priorities);
const STATUS_FOR_KIND = { work: 'working', review: 'reviewing', collab: 'collaborating', approval: 'waiting' };

export class WorkflowEngine {
  constructor({ executor }) {
    this.executor = executor;
    this.clock = new SimClock();
    this.listeners = new Set();
    this.decisions = new Map(); // taskId -> resolver awaiting the supervisor
    this.blockDecisions = new Map(); // taskId -> resolver awaiting inputs after BLOCKED
    this.healthProvider = null;      // (projectId) => DocumentStore.health()
    this.failureDecisions = new Map(); // taskId -> resolver awaiting retry/demo/cancel after a live failure
    this.busy = {};             // agentId -> number of active stages
    this.seq = { task: 0, activity: 0, doc: 0, docNo: {} };
    this.pendingEmit = false;
    this.brokers = new Map();   // taskId -> CollaborationBroker (budgets live for the whole task, revisions included)

    this.state = {
      simulated: executor.simulated,
      liveLabel: '',
      liveProviders: [], // which providers are active (shown in the badge tooltip)
      speed: 1,
      agents: Object.fromEntries(
        agents.map((a) => [a.id, { status: 'idle', taskId: null, stageId: null, location: { type: 'desk' }, bubble: null }])
      ),
      tasks: [],
      activity: [],
      documents: seedDocuments.map((d) => ({ ...d, source: 'library' })),
      deliverables: [],
      chats: {},
      meeting: null, // { id, topic, agentIds, messages:[{role,agentId?,text,ts}], thinking }
    };
    this.log('system', 'تم تشغيل المكتب الفني — الوكلاء جاهزون', null, null);
  }

  /** Re-read the executor mode (called once the backend health check returns). */
  refreshMode() {
    this.set({ simulated: this.executor.simulated, liveLabel: this.executor.label || '', liveProviders: this.executor.providers || [] });
    const problems = this.executor.configProblems || [];
    if (problems.length) this.log('system', `⛔ تشغيل الوكلاء الحقيقيين موقوف: ملفات تعليمات غير صالحة (${problems.length}) — ${problems[0]}`);
    else this.log('system', this.executor.simulated ? 'وضع المحاكاة: لا يوجد مزوّد نموذج مُهيّأ' : `وضع الوكلاء الحقيقيين: ${(this.executor.providers || []).join(' + ') || 'مزوّد'} عبر الخادم`);
  }

  // ── subscription ───────────────────────────────────────────
  subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getState = () => this.state;
  dispose() { this.clock.dispose(); }

  set(patch) {
    this.state = { ...this.state, ...patch };
    if (this.pendingEmit) return;
    this.pendingEmit = true;
    queueMicrotask(() => { this.pendingEmit = false; this.listeners.forEach((f) => f()); });
  }

  patchAgent(id, patch) {
    this.set({ agents: { ...this.state.agents, [id]: { ...this.state.agents[id], ...patch } } });
  }

  patchTask(id, fn) {
    this.set({ tasks: this.state.tasks.map((t) => (t.id === id ? fn(t) : t)) });
  }

  patchStage(taskId, idx, patch) {
    this.patchTask(taskId, (t) => ({ ...t, stages: t.stages.map((s, i) => (i === idx ? { ...s, ...patch } : s)) }));
  }

  getTask = (id) => this.state.tasks.find((t) => t.id === id);

  log(type, text, agentId = null, taskId = null) {
    const entry = { id: ++this.seq.activity, ts: Date.now(), type, text, agentId, taskId };
    this.set({ activity: [entry, ...this.state.activity].slice(0, 300) });
  }

  // ── public actions ─────────────────────────────────────────
  setSpeed(s) { this.clock.setSpeed(s); this.set({ speed: s }); }

  /** request: { clientId, projectId, serviceId, priority, description, documents:[names] } */
  createTask(request) {
    const service = serviceById[request.serviceId];
    const project = projectById[request.projectId];
    const seq = ++this.seq.task;
    const id = `T-${String(seq).padStart(3, '0')}`;
    const req = { ...request, documents: request.documents || [] };
    // The Chief's plan: who takes part, what is missing, and whether anyone is asked to do something they may not.
    const plan = planTask({ request: req, service });
    const eff = effectiveService(service, plan);
    const task = {
      id, request: req, plan,
      status: 'running', stageIndex: 0, revisionCount: 0, createdAt: Date.now(),
      supervisorNote: null, draft: null, deliverableId: null, mode: null, failure: null,
      usage: { inputTokens: 0, outputTokens: 0, calls: 0 }, apiErrors: 0,
      collab: [], escalations: [], decisions: [], comments: [],
      stages: stageDefs.map((def) => ({
        id: def.id, name: def.name, kind: def.kind, status: 'pending', actorIds: actorIdsFor(def, eff),
        summary: '', output: '', startedAt: null, endedAt: null, loops: 0,
        source: null, reports: [], requests: [], usage: null, provider: null, model: null,
      })),
    };
    // Attached documents enter the library as incoming documents.
    const atts = task.request.attachments || [];
    const incoming = task.request.documents.map((name, i) => ({
      id: `inc-${id}-${i}`, code: `${project.code}-INC-${String(++this.seq.doc).padStart(4, '0')}`, rev: '0',
      title: name, type: atts[i]?.voice ? 'ملاحظة صوتية' : 'وارد مع الطلب', project: project.code, source: 'request', taskId: id,
      url: atts[i]?.url || null, // lets the Documents tab open the original file
    }));
    this.set({ tasks: [task, ...this.state.tasks], documents: [...incoming, ...this.state.documents] });
    this.log('system', `طلب جديد ${id}: ${service.short} — ${project.code}`, 'chief', id);
    this.log('plan', `خطة الإسناد: ${plan.disciplines.map((d) => agentById[d.agentId].short).join('، ')}${plan.missingInformation.length ? ` — نواقص مرصودة: ${plan.missingInformation.length}` : ''}`, 'chief', id);
    plan.violations.forEach((v) => {
      this.log('system', `⛔ صلاحية غير مسموحة: ${v.reason} (مرحلة ${v.stageId})`, v.agentId, id);
      this.escalate(id, { from: 'chief', to: v.agentId, kind: 'escalate', question: `إسناد غير مسموح: ${v.reason}`, reason: 'مخالفة صلاحيات وقت التخطيط' });
    });
    this.runTask(id).catch((e) => { console.error(e); this.log('system', `تعذر إكمال ${id}: ${e.message}`, null, id); });
    return id;
  }

  // ── supervisor decisions (all logged on the task) ──────────
  // The workflow cannot pass the supervisor stage without one of these calls.
  decide(taskId, d) {
    const resolver = this.decisions.get(taskId);
    const t = this.getTask(taskId);
    if (!resolver || !t) return false;
    const entry = { type: d.type, note: (d.note || '').trim(), ts: Date.now(), rev: revLetter(t.revisionCount), by: brand.supervisor.name };
    this.patchTask(taskId, (x) => ({ ...x, decisions: [...x.decisions, entry] }));
    resolver({ type: d.type, note: entry.note });
    return true;
  }
  /** comment is optional and is kept with the decision and in the deliverable. */
  approve(taskId, comment = '') { return this.decide(taskId, { type: 'approve', note: comment }); }
  reject(taskId, note) { return this.decide(taskId, { type: 'reject', note }); }
  /** Returns false when the revision-loop budget is exhausted. */
  requestRevision(taskId, note) {
    const t = this.getTask(taskId);
    if (!t || t.revisionCount >= maxRevisionLoops) return false;
    return this.decide(taskId, { type: 'revise', note });
  }
  /** A supervisor comment that is not a decision (kept in the task and the deliverable). */
  addComment(taskId, text) {
    const note = String(text || '').trim();
    if (!note || !this.getTask(taskId)) return false;
    this.patchTask(taskId, (t) => ({ ...t, comments: [...t.comments, { text: note, ts: Date.now(), by: brand.supervisor.name }] }));
    this.log('approval', `تعليق المشرف الفني: «${note.length > 80 ? note.slice(0, 80) + '…' : note}»`, null, taskId);
    return true;
  }

  /** Hand an unresolved matter to the supervisor (shown in the task and in the deliverable). */
  escalate(taskId, e) {
    this.patchTask(taskId, (t) => ({ ...t, escalations: [...t.escalations, { id: t.escalations.length + 1, ts: Date.now(), ...e }] }));
  }

  async chat(agentId, text) {
    const history = this.state.chats[agentId] || [];
    const add = (m) => this.set({ chats: { ...this.state.chats, [agentId]: [...(this.state.chats[agentId] || []), m] } });
    add({ role: 'user', text, ts: Date.now() });
    const agent = agentById[agentId];
    const task = this.getTask(this.state.agents[agentId].taskId);
    await new Promise((r) => setTimeout(r, 700));
    const reply = await this.executor.reply({ agent, message: text, task, history });
    add({ role: 'agent', text: reply, ts: Date.now() });
  }

  // ── meetings ───────────────────────────────────────────────
  /** Agents that are free to join a meeting (no stage running). */
  isFree(agentId) { return !this.busy[agentId] && !this.state.agents[agentId].taskId; }

  /** The supervisor picks agents; they walk to the boardroom. Returns {ok, message}. */
  startMeeting({ agentIds, topic }) {
    if (this.state.meeting) return { ok: false, message: 'هناك اجتماع جارٍ بالفعل — أنهِه أولاً.' };
    const ids = [...new Set(agentIds)].filter((id) => agentById[id] && this.isFree(id));
    if (!ids.length) return { ok: false, message: 'اختر وكيلاً واحداً على الأقل (غير مشغول بمهمة).' };
    const meeting = { id: Date.now(), topic: (topic || '').trim() || 'اجتماع تنسيقي', agentIds: ids, messages: [], thinking: false };
    this.set({ meeting });
    this.log('meeting', `بدأ اجتماع «${meeting.topic}» في قاعة الاجتماعات (${ids.length} مشاركين)`, ids[0]);
    this.moveTo(ids, { type: 'room', roomId: 'boardroom' }, false);
    ids.forEach((id) => this.say(id, 'وصلت إلى قاعة الاجتماعات'));
    return { ok: true, message: 'الوكلاء في طريقهم إلى قاعة الاجتماعات.' };
  }

  /** The supervisor speaks; every participant answers (in parallel). */
  async meetingSay(text) {
    const m0 = this.state.meeting;
    if (!m0 || m0.thinking || !text.trim()) return;
    const add = (msg) => { const m = this.state.meeting; if (m && m.id === m0.id) this.set({ meeting: { ...m, messages: [...m.messages, msg] } }); };
    add({ role: 'user', text: text.trim(), ts: Date.now() });
    // If the supervisor names someone, only they answer; otherwise everyone present does.
    const named = mentionedAgents(text);
    const present = named.filter((id) => m0.agentIds.includes(id));
    if (named.length && !present.length) {
      add({ role: 'system', text: `${named.map((id) => agentById[id].short).join('، ')} ليس في الاجتماع. أضِفه بإنهاء الاجتماع وبدء اجتماع جديد، أو خاطب أحد الحاضرين.`, ts: Date.now() });
      return;
    }
    const targets = present.length ? present : m0.agentIds;
    this.set({ meeting: { ...this.state.meeting, thinking: true } });
    const history = this.state.meeting.messages.filter((x) => x.role !== 'system').map((x) => ({ role: x.role === 'user' ? 'user' : 'agent', text: x.agentId ? `${agentById[x.agentId].short}: ${x.text}` : x.text }));
    await Promise.all(targets.map(async (id) => {
      let reply;
      try {
        reply = await this.executor.reply({
          agent: agentById[id], task: null, history,
          message: `[اجتماع «${m0.topic}» بحضور ${m0.agentIds.map((a) => agentById[a].short).join('، ')}${present.length ? `؛ المشرف يخاطبك أنت تحديداً` : ''}] ${text.trim()}`,
        });
      } catch { reply = 'تعذر الرد الآن.'; }
      add({ role: 'agent', agentId: id, text: reply, ts: Date.now() });
      this.say(id, reply.length > 80 ? reply.slice(0, 80) + '…' : reply);
    }));
    const m = this.state.meeting;
    if (m && m.id === m0.id) this.set({ meeting: { ...m, thinking: false } });
  }

  /** End the meeting; free agents walk back to their desks. */
  endMeeting() {
    const m = this.state.meeting;
    if (!m) return;
    this.set({ meeting: null });
    this.log('meeting', `انتهى اجتماع «${m.topic}»`, m.agentIds[0]);
    const back = m.agentIds.filter((id) => !this.busy[id] && !this.state.agents[id].taskId);
    if (back.length) this.moveTo(back, { type: 'desk' }, false);
  }

  /** QA/QC walks to the agent's desk to review work in progress. */
  requestReview(agentId) {
    const st = this.state.agents[agentId];
    if (agentId === 'qaqc') return { ok: false, message: 'مهندس الجودة هو المراجع — اختر وكيلاً آخر.' };
    if (!st.taskId) return { ok: false, message: 'لا يوجد عمل جارٍ لدى هذا الوكيل لمراجعته الآن.' };
    const name = agentById[agentId].name;
    this.log('review', `طلب مراجعة مبكرة لعمل ${name}`, 'qaqc', st.taskId);
    (async () => {
      await this.moveTo(['qaqc'], { type: 'agent', agentId });
      this.say('qaqc', `مراجعة سريعة لعمل ${name}…`);
      await this.clock.wait(2500);
      this.say('qaqc', 'لا ملاحظات مانعة في الوقت الحالي');
      this.log('review', `مراجعة مبكرة لعمل ${name}: لا ملاحظات مانعة`, 'qaqc', st.taskId);
      await this.clock.wait(1500);
      if (!this.busy.qaqc) this.moveTo(['qaqc'], { type: 'desk' }, false);
    })();
    return { ok: true, message: 'تم إرسال مهندس الجودة لمراجعة العمل.' };
  }

  // ── movement & speech ──────────────────────────────────────
  say(agentId, text) {
    this.patchAgent(agentId, { bubble: { text, at: performance.now(), dur: 3800 } });
  }

  currentPoint(agentId) { return locationPoint(agentId, this.state.agents[agentId].location); }

  /** Move agents; resolves after the estimated walking time (if wait=true). */
  async moveTo(ids, target, wait = true) {
    let longest = 0;
    ids.forEach((id) => {
      const from = this.currentPoint(id);
      let loc = target;
      if (target.type === 'room') {
        const taken = new Set(
          Object.entries(this.state.agents)
            .filter(([k, a]) => k !== id && a.location.type === 'room' && a.location.roomId === target.roomId)
            .map(([, a]) => a.location.slot)
        );
        let slot = 0; while (taken.has(slot)) slot++;
        loc = { ...target, slot };
      }
      const to = locationPoint(id, loc);
      longest = Math.max(longest, travelMs(from, to));
      const moving = from.x !== to.x || from.z !== to.z;
      this.patchAgent(id, { location: loc });
      if (moving && loc.type === 'room') this.log('move', `${agentById[id].name} ينتقل إلى ${this.roomName(loc.roomId)}`, id, this.state.agents[id].taskId);
    });
    if (wait) await this.clock.wait(longest);
  }

  roomName(id) { return roomById[id]?.name || id; }

  // ── workflow runner ────────────────────────────────────────
  async runTask(taskId) {
    let i = 0;
    while (i < stageDefs.length) {
      const def = stageDefs[i];
      if (i === 1) { const ok = await this.validateInputs(taskId); if (!ok) return; }
      if (def.kind !== 'approval') {
        try { await this.runStage(taskId, i); } catch (e) {
          if (e?.name !== 'TaskCancelled') throw e;
          this.patchTask(taskId, (t) => ({ ...t, status: 'cancelled', failure: null }));
          this.log('system', `أُلغيت المهمة ${taskId} بقرار المشرف بعد فشل التنفيذ`, null, taskId);
          return;
        }
        i++; continue;
      }

      const decision = await this.awaitSupervisor(taskId, i);
      if (decision.type === 'approve') {
        this.patchStage(taskId, i, { status: 'done', endedAt: Date.now(), summary: 'اعتمد المشرف الفني المخرج' });
        this.patchTask(taskId, (t) => ({ ...t, status: 'running' }));
        this.log('approval', `اعتمد المشرف الفني المخرج${decision.note ? ` — «${decision.note}»` : ''}`, null, taskId);
        i++;
      } else if (decision.type === 'revise') {
        const target = stageDefs.findIndex((s) => s.id === revisionTarget);
        this.patchTask(taskId, (t) => ({
          ...t, status: 'running', revisionCount: t.revisionCount + 1, supervisorNote: decision.note || '',
          stages: t.stages.map((s, k) => (k >= target && k <= i ? { ...s, status: 'pending', loops: s.loops + 1 } : s)),
        }));
        this.log('approval', `طلب المشرف الفني تعديلاً: «${decision.note || '—'}»`, null, taskId);
        i = target;
      } else {
        this.patchStage(taskId, i, { status: 'rejected', endedAt: Date.now(), summary: decision.note || 'رفض المشرف الفني المخرج' });
        this.patchTask(taskId, (t) => ({ ...t, status: 'rejected', supervisorNote: decision.note || '' }));
        this.log('approval', `رفض المشرف الفني المهمة ${taskId}${decision.note ? `: «${decision.note}»` : ''}`, null, taskId);
        return;
      }
    }
    this.patchTask(taskId, (t) => ({ ...t, status: 'completed' }));
    this.log('system', `اكتملت المهمة ${taskId} وصدر المخرج`, 'doccontrol', taskId);
  }

  /** Phase 4 INPUT_VALIDATION: a task with NO documents cannot start. It is BLOCKED and asks for them — nothing is assumed. */
  async validateInputs(taskId) {
    for (;;) {
      const task = this.getTask(taskId); const cx = this.context(task);
      const blocker = inputBlocker({ task, service: cx.service });
      if (!blocker) { if (task.blocker) this.patchTask(taskId, (t) => ({ ...t, status: 'running', blocker: null })); return true; }
      const info = { ...blocker, at: Date.now(), attempts: (task.blocker?.attempts || 0) + 1 };
      this.patchTask(taskId, (t) => ({ ...t, status: 'blocked', blocker: info }));
      this.log('system', `⛔ المهمة معطّلة: ${blocker.reason} — أرفق المستندات أو ألغِ المهمة`, 'chief', taskId);
      this.say('chief', 'ينقصني مستندات لبدء المهمة');
      const d = await new Promise((resolve) => this.blockDecisions.set(taskId, resolve));
      this.blockDecisions.delete(taskId);
      if (d.type === 'cancel') { this.patchTask(taskId, (t) => ({ ...t, status: 'cancelled', blocker: null })); this.log('system', `أُلغيت المهمة ${taskId} (مدخلات ناقصة)`, null, taskId); return false; }
      const docs = (d.documents || []).map((x) => String(x).trim()).filter(Boolean);
      this.patchTask(taskId, (t) => ({ ...t, request: { ...t.request, documents: [...t.request.documents, ...docs] } }));
      this.log('approval', `أُضيفت مدخلات للمهمة: ${docs.join('، ') || '—'}`, null, taskId);
    }
  }

  /** Supervisor supplies missing inputs (document names/ids) or cancels a BLOCKED task. */
  resolveBlock(taskId, decision) {
    const f = this.blockDecisions.get(taskId);
    if (!f) return { ok: false, message: 'المهمة ليست معطّلة' };
    if (decision?.type === 'provide' && !(decision.documents || []).some((x) => String(x).trim())) return { ok: false, message: 'أدخل اسم مستند واحد على الأقل' };
    f(decision); return { ok: true };
  }

  /** Library health supplier for the quality gates (set by the app; the engine never imports the library). */
  setHealthProvider(fn) { this.healthProvider = typeof fn === 'function' ? fn : null; }

  context(task) {
    const service = effectiveService(serviceById[task.request.serviceId], task.plan);
    const project = projectById[task.request.projectId];
    return {
      service, project, client: clientById[project.clientId], priority: priorityById[task.request.priority] || priorities[1],
      primary: agentById[service.primary], supporting: service.supporting.map((id) => agentById[id]),
    };
  }

  async runStage(taskId, idx) {
    const def = stageDefs[idx];
    const task = this.getTask(taskId);
    const cx = this.context(task);
    const actorIds = actorIdsFor(def, cx.service);
    const partIds = participantIdsFor(def, cx.service);
    const status = STATUS_FOR_KIND[def.kind] || 'working';

    this.patchTask(taskId, (t) => ({ ...t, stageIndex: idx, status: 'running' }));
    this.patchStage(taskId, idx, { status: 'active', startedAt: Date.now(), actorIds, summary: '', output: '' });
    this.log('stage', `بدأت مرحلة «${def.name}»`, actorIds[0], taskId);

    partIds.forEach((id) => {
      this.busy[id] = (this.busy[id] || 0) + 1;
      this.patchAgent(id, { status, taskId, stageId: def.id });
    });

    const target =
      def.room === 'desk' ? { type: 'desk' }
      : def.room === 'primaryDesk' ? { type: 'agent', agentId: cx.primary.id }
      : { type: 'room', roomId: def.room };
    await this.moveTo(partIds, target);

    // Issuance needs the number/revision up front.
    const rev = revLetter(task.revisionCount);
    let docInfo = null;
    if (def.id === 'issuance') {
      const key = `${cx.project.code}-${cx.service.prefix}`;
      const n = (this.seq.docNo[key] || 0) + 1;
      docInfo = { docNo: formatDocNo(cx.project.code, cx.service.prefix, n), rev, seqKey: key, seq: n };
    }

    const fresh = this.getTask(taskId);
    // Permission gate: an agent is never asked to do work outside its profile (src/agents/permissions.js).
    const denied = actorIds.map((id) => ({ id, res: canPerform(agentById[id], capabilityFor(def, cx.service, id)) })).filter((x) => !x.res.ok);
    let result;
    if (denied.length) {
      const why = denied.map((x) => x.res.reason).join('؛ ');
      this.log('system', `⛔ لم تُنفَّذ مرحلة «${def.name}»: ${why}`, denied[0].id, taskId);
      this.escalate(taskId, { from: 'chief', to: denied[0].id, kind: 'escalate', question: `مرحلة «${def.name}» لم تُنفَّذ`, reason: why });
      result = { summary: `⛔ لم تُنفَّذ: ${why}`, output: `> ⛔ لم تُنفَّذ هذه المرحلة: ${why}`, source: 'blocked' };
    } else {
      for (;;) {
        const cur = this.getTask(taskId);
        try {
          result = await this.executor.execute({
        task: cur, demoMode: cur.mode === 'demo', stage: def, stageIndex: idx,
        actors: actorIds.map((id) => agentById[id]), primary: cx.primary, supporting: cx.supporting,
        service: cx.service, project: cx.project, client: cx.client, priority: cx.priority, plan: fresh.plan,
        previous: Object.fromEntries(fresh.stages.map((s) => [s.id, { summary: s.summary, output: s.output }])),
        documents: this.state.documents, docInfo, supervisorNote: fresh.supervisorNote,
        ctx: { wait: (ms) => this.clock.wait(ms), say: (id, text) => this.say(id, text) },
          });
          break;
        } catch (e) {
          // LIVE failure: stop, show the REAL error, and wait for an explicit supervisor decision.
          const decision = await this.awaitFailureDecision(taskId, idx, def, actorIds, e);
          if (decision === 'cancel') { this.release(partIds); throw Object.assign(new Error('cancelled'), { name: 'TaskCancelled' }); }
        }
      }
    }
    const source = result.source || (this.executor.simulated ? 'simulated' : 'live');
    this.account(taskId, def, result);

    // Agents may ask each other questions during the collaboration stage — through the broker only.
    if (def.kind === 'collab' && !denied.length) {
      const before = (this.getTask(taskId).stages.find((s) => s.id === 'execution')?.requests) || [];
      const log = await this.runCollaboration(taskId, cx, [...before, ...(result.requests || [])]);
      if (log.markdown) result = { ...result, output: `${result.output}\n\n${log.markdown}`, summary: `${result.summary}${log.messages ? ` — ${log.messages} طلب تعاون` : ''}${log.escalated ? `، ${log.escalated} للمشرف` : ''}` };
    }

    this.patchStage(taskId, idx, {
      status: 'done', endedAt: Date.now(), summary: result.summary, output: result.output, source,
      reports: result.reports || [], requests: result.requests || [], usage: result.usage || null,
      provider: result.provider || null, model: result.model || null,
    });
    this.log('stage', `${def.name}: ${result.summary}`, actorIds[0], taskId);

    if (docInfo) this.issue(taskId, cx, docInfo);
    this.release(partIds);
  }

  /**
   * A live stage failed. Phase 4 rule: never silently replace it with simulated text. The task is marked
   * `failed` with the real error and waits for resolveFailure(taskId, 'retry' | 'demo' | 'cancel').
   */
  async awaitFailureDecision(taskId, idx, def, actorIds, e) {
    const failure = { stageId: def.id, stageName: def.name, agentId: e.agentId || actorIds[0] || null, code: e.code || 'error', message: e.message || 'فشل غير معروف', recoverable: !!e.recoverable, at: Date.now(), attempts: (this.getTask(taskId).failure?.attempts || 0) + 1 };
    this.patchTask(taskId, (t) => ({ ...t, status: 'failed', failure, apiErrors: t.apiErrors + 1 }));
    this.patchStage(taskId, idx, { status: 'failed', endedAt: Date.now(), summary: `فشل التنفيذ: ${failure.message}` });
    this.log('system', `⛔ فشل «${def.name}»: ${failure.message} — بانتظار قرار المشرف (إعادة المحاولة / التحويل إلى المحاكاة / الإلغاء)`, failure.agentId, taskId);
    this.say(actorIds[0], 'تعذر التنفيذ — بانتظار قرارك');
    const decision = await new Promise((resolve) => this.failureDecisions.set(taskId, resolve));
    this.failureDecisions.delete(taskId);
    this.log('approval', `قرار المشرف بعد الفشل: ${{ retry: 'إعادة المحاولة', demo: 'التحويل إلى وضع المحاكاة لهذه المهمة', cancel: 'إلغاء المهمة' }[decision]}`, null, taskId);
    if (decision === 'demo') this.patchTask(taskId, (t) => ({ ...t, mode: 'demo' }));
    if (decision !== 'cancel') {
      this.patchTask(taskId, (t) => ({ ...t, status: 'running', failure: null }));
      this.patchStage(taskId, idx, { status: 'active', startedAt: Date.now(), summary: '', output: '' });
    }
    return decision;
  }

  /** Supervisor's answer to a failed live stage. */
  resolveFailure(taskId, decision) {
    if (!['retry', 'demo', 'cancel'].includes(decision)) return { ok: false, message: 'قرار غير معروف' };
    const f = this.failureDecisions.get(taskId);
    if (!f) return { ok: false, message: 'لا فشل معلّق لهذه المهمة' };
    f(decision); return { ok: true };
  }

  /** Return agents to their desks and idle (unless still busy elsewhere). */
  release(ids) {
    ids.forEach((id) => {
      this.busy[id] = Math.max(0, (this.busy[id] || 0) - 1);
      if (!this.busy[id]) this.patchAgent(id, { status: 'idle', taskId: null, stageId: null });
    });
    const idle = ids.filter((id) => !this.busy[id]);
    if (idle.length) this.moveTo(idle, { type: 'desk' }, false);
  }

  async awaitSupervisor(taskId, idx) {
    const task = this.getTask(taskId);
    const cx = this.context(task);
    const rev = revLetter(task.revisionCount);
    const key = `${cx.project.code}-${cx.service.prefix}`;
    const docNo = formatDocNo(cx.project.code, cx.service.prefix, (this.seq.docNo[key] || 0) + 1);
    const reports = task.stages.flatMap((s) => (s.reports || []).filter((r) => r.report));
    let health = null; try { health = this.healthProvider?.(cx.project.id) || null; } catch { health = null; }
    const gates = evaluateGates({ task, service: cx.service, reports, calcs: task.calcs || [], health });
    const draft = {
      docNo, rev, gates, title: cx.service.deliverable, project: cx.project.code,
      markdown: buildDeliverable({ task, ...cx, docNo, rev, simulated: this.executor.simulated || task.mode === 'demo', draft: true, agentsById: agentById }),
    };
    this.patchTask(taskId, (t) => ({ ...t, status: 'awaiting_approval', draft }));
    this.patchStage(taskId, idx, { status: 'active', startedAt: Date.now(), actorIds: [], summary: 'بانتظار قرار المشرف الفني' });
    this.busy.chief = (this.busy.chief || 0) + 1;
    this.patchAgent('chief', { status: 'waiting', taskId, stageId: 'supervisor' });
    this.say('chief', `المخرج ${docNo} Rev ${rev} جاهز لاعتماد المشرف`);
    this.log('approval', `بانتظار اعتماد المشرف الفني: ${docNo} Rev ${rev}`, 'chief', taskId);
    const decision = await new Promise((resolve) => this.decisions.set(taskId, resolve));
    this.decisions.delete(taskId);
    this.release(['chief']);
    return decision;
  }

  /** Token usage and API errors of one executor result, on the task and in the feed. */
  account(taskId, def, result) {
    const u = result.usage;
    if (u || result.error) {
      this.patchTask(taskId, (t) => ({
        ...t,
        usage: u ? { inputTokens: t.usage.inputTokens + (u.inputTokens || 0), outputTokens: t.usage.outputTokens + (u.outputTokens || 0), calls: t.usage.calls + 1 } : t.usage,
        apiErrors: t.apiErrors + (result.error ? 1 : 0),
      }));
    }
    if (result.error) this.log('system', `⚠ ${def.name}: ${result.error.message}${result.source === 'fallback' ? ' — استُبدل بمحتوى محاكى' : ''}`, null, taskId);
  }

  broker(taskId, cx) {
    if (!this.brokers.has(taskId)) this.brokers.set(taskId, new CollaborationBroker({ allowed: [cx.primary.id, ...cx.supporting.map((a) => a.id)] }));
    return this.brokers.get(taskId);
  }

  /**
   * Run the agent-to-agent requests collected from the specialists. Every request:
   * validated by the broker → requester walks to the other agent → answer →
   * logged. Unresolved or refused-for-budget items become escalations.
   * @returns {{ markdown:string, messages:number, escalated:number }}
   */
  async runCollaboration(taskId, cx, requests) {
    const broker = this.broker(taskId, cx);
    const name = (id) => agentById[id]?.short || id;
    const startMsgs = broker.messages.length;
    const startEsc = broker.escalations.length;
    let queue = requests.map((r) => ({ ...r }));
    for (let round = 1; queue.length; round++) {
      const next = [];
      for (const req of queue) {
        const v = broker.submit(req, round);
        if (!v.ok) {
          this.log('collab', `رُفض طلب تعاون (${v.reason}): ${name(req.from)} ← ${name(req.to)}`, req.from, taskId);
          if (v.escalate) broker.escalate(req, v.reason);
          continue;
        }
        const msg = broker.accept(req, round);
        this.log('collab', `${name(req.from)} ← ${name(req.to)} (${KIND_LABEL[req.kind]}): ${req.question}`, req.from, taskId);
        await this.moveTo([req.from], { type: 'agent', agentId: req.to });
        this.say(req.from, `سؤال إلى ${name(req.to)}: ${req.question.length > 60 ? req.question.slice(0, 60) + '…' : req.question}`);
        let ans;
        try {
          ans = await this.executor.answer({ req, task: this.getTask(taskId), documents: this.state.documents, ctx: { wait: (ms) => this.clock.wait(ms), say: (id, t) => this.say(id, t) } });
        } catch (e) {
          ans = { answer: `تعذر الحصول على رد (${e.message})`, resolved: false, followUp: '', source: 'fallback', error: { message: e.message, code: e.code || 'error' } };
        }
        this.account(taskId, { name: 'تعاون بين الوكلاء' }, ans);
        this.say(req.to, ans.speech || (ans.answer.length > 80 ? ans.answer.slice(0, 80) + '…' : ans.answer));
        broker.resolve(msg, { status: ans.resolved ? 'resolved' : 'unresolved', answer: ans.answer, source: ans.source || 'simulated' });
        this.log('collab', `${name(req.to)} → ${name(req.from)}: ${ans.answer}`, req.to, taskId);
        if (!ans.resolved) broker.escalate(req, 'لم يُحسم الطلب ويحتاج قرار المشرف', { answer: ans.answer });
        else if (ans.followUp) next.push({ from: req.to, to: req.from, kind: 'clarification', question: ans.followUp, reason: 'متابعة على الرد' });
        await this.moveTo([req.from], { type: 'room', roomId: 'boardroom' });
      }
      queue = next;
    }
    // Publish the (full, cumulative) log to the task.
    const messages = broker.messages.map((m) => ({ ...m }));
    this.patchTask(taskId, (t) => ({
      ...t, collab: messages,
      escalations: [...t.escalations.filter((e) => e.origin !== 'collab'), ...broker.escalations.map((e) => ({ ...e, origin: 'collab' }))],
    }));
    const mine = broker.messages.slice(startMsgs);
    const esc = broker.escalations.slice(startEsc);
    const md = [];
    if (mine.length) {
      md.push('**تبادل بين التخصصات (مسجَّل):**');
      mine.forEach((m) => md.push(`- [${KIND_LABEL[m.kind]}] ${name(m.from)} ← ${name(m.to)}: ${m.question}\n  - الرد (${m.status === 'resolved' ? 'محسوم' : 'غير محسوم'}${m.source === 'simulated' ? '، محاكى' : ''}): ${m.answer}`));
    }
    if (esc.length) {
      md.push('', '**مُصعَّد إلى المشرف الفني:**');
      esc.forEach((e) => md.push(`- ${name(e.from)} ← ${name(e.to)}: ${e.question} — ${e.reason}`));
    }
    return { markdown: md.join('\n'), messages: mine.length, escalated: esc.length };
  }

  issue(taskId, cx, docInfo) {
    const task = this.getTask(taskId);
    this.seq.docNo[docInfo.seqKey] = docInfo.seq;
    const markdown = buildDeliverable({
      task, ...cx, docNo: docInfo.docNo, rev: docInfo.rev, simulated: this.executor.simulated || task.mode === 'demo', draft: false, agentsById: agentById,
    });
    const deliverable = {
      id: `dl-${taskId}-${docInfo.rev}`, taskId, docNo: docInfo.docNo, rev: docInfo.rev, title: cx.service.deliverable,
      project: cx.project.code, markdown, issuedAt: Date.now(),
    };
    this.set({
      deliverables: [deliverable, ...this.state.deliverables],
      documents: [
        { id: deliverable.id, code: deliverable.docNo, rev: deliverable.rev, title: deliverable.title, type: 'مخرج صادر', project: cx.project.code, source: 'deliverable', taskId },
        ...this.state.documents,
      ],
    });
    this.patchTask(taskId, (t) => ({ ...t, deliverableId: deliverable.id }));
    this.log('deliverable', `صدر ${deliverable.docNo} Rev ${deliverable.rev}`, 'doccontrol', taskId);
  }
}
