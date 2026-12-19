// ─────────────────────────────────────────────────────────────
// WorkflowEngine — event-driven runner for the fixed workflow (workflow.js).
//
// * Owns ALL state. The 3D scene and the React UI only read getState() and
//   call the public actions (createTask / approve / requestRevision /
//   reject / chat / requestReview / setSpeed).
// * Delegates the actual "work" of every stage to an Executor
//   (SimulatedExecutor now, ClaudeExecutor later).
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
    this.busy = {};             // agentId -> number of active stages
    this.seq = { task: 0, activity: 0, doc: 0, docNo: {} };
    this.pendingEmit = false;

    this.state = {
      simulated: executor.simulated,
      liveLabel: '',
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
    this.set({ simulated: this.executor.simulated, liveLabel: this.executor.label || '' });
    this.log('system', this.executor.simulated ? 'وضع المحاكاة: لا يوجد مفتاح للنموذج' : 'وضع الوكلاء الحقيقيين: النماذج متصلة عبر الخادم');
  }

  // ── subscription ───────────────────────────────────────────────────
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

  // ── public actions ─────────────────────────────────────────────────────
  setSpeed(s) { this.clock.setSpeed(s); this.set({ speed: s }); }

  /** request: { clientId, projectId, serviceId, priority, description, documents:[names], attachments:[...] } */
  createTask(request) {
    const service = serviceById[request.serviceId];
    const project = projectById[request.projectId];
    const seq = ++this.seq.task;
    const id = `T-${String(seq).padStart(3, '0')}`;
    const task = {
      id, request: { ...request, documents: request.documents || [] },
      status: 'running', stageIndex: 0, revisionCount: 0, createdAt: Date.now(),
      supervisorNote: null, draft: null, deliverableId: null,
      stages: stageDefs.map((def) => ({
        id: def.id, name: def.name, kind: def.kind, status: 'pending', actorIds: actorIdsFor(def, service),
        summary: '', output: '', startedAt: null, endedAt: null, loops: 0,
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
    this.runTask(id).catch((e) => { console.error(e); this.log('system', `تعذر إكمال ${id}: ${e.message}`, null, id); });
    return id;
  }

  approve(taskId) { this.decisions.get(taskId)?.({ type: 'approve' }); }
  reject(taskId, note) { this.decisions.get(taskId)?.({ type: 'reject', note }); }
  /** Returns false when the revision-loop budget is exhausted. */
  requestRevision(taskId, note) {
    const t = this.getTask(taskId);
    if (!t || t.revisionCount >= maxRevisionLoops) return false;
    this.decisions.get(taskId)?.({ type: 'revise', note });
    return true;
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

  // ── meetings ─────────────────────────────────────────────────────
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

  /** The supervisor speaks. If the message names someone present, only they answer; otherwise everyone present does (in parallel). */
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

  // ── movement & speech ──────────────────────────────────────────────────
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

  // ── workflow runner ───────────────────────────────────────────────────────
  async runTask(taskId) {
    let i = 0;
    while (i < stageDefs.length) {
      const def = stageDefs[i];
      if (def.kind !== 'approval') { await this.runStage(taskId, i); i++; continue; }

      const decision = await this.awaitSupervisor(taskId, i);
      if (decision.type === 'approve') {
        this.patchStage(taskId, i, { status: 'done', endedAt: Date.now(), summary: 'اعتمد المشرف الفني المخرج' });
        this.patchTask(taskId, (t) => ({ ...t, status: 'running' }));
        this.log('approval', 'اعتمد المشرف الفني المخرج', null, taskId);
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

  context(task) {
    const service = serviceById[task.request.serviceId];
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
    const result = await this.executor.execute({
      task: fresh, stage: def, stageIndex: idx,
      actors: actorIds.map((id) => agentById[id]), primary: cx.primary, supporting: cx.supporting,
      service: cx.service, project: cx.project, client: cx.client, priority: cx.priority,
      previous: Object.fromEntries(fresh.stages.map((s) => [s.id, { summary: s.summary, output: s.output }])),
      documents: this.state.documents, docInfo, supervisorNote: fresh.supervisorNote,
      ctx: { wait: (ms) => this.clock.wait(ms), say: (id, text) => this.say(id, text) },
    });

    this.patchStage(taskId, idx, { status: 'done', endedAt: Date.now(), summary: result.summary, output: result.output });
    this.log('stage', `${def.name}: ${result.summary}`, actorIds[0], taskId);

    if (docInfo) this.issue(taskId, cx, docInfo);
    this.release(partIds);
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
    const draft = {
      docNo, rev,
      markdown: buildDeliverable({ task, ...cx, docNo, rev, simulated: this.executor.simulated, draft: true, agentsById: agentById }),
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

  issue(taskId, cx, docInfo) {
    const task = this.getTask(taskId);
    this.seq.docNo[docInfo.seqKey] = docInfo.seq;
    const markdown = buildDeliverable({
      task, ...cx, docNo: docInfo.docNo, rev: docInfo.rev, simulated: this.executor.simulated, draft: false, agentsById: agentById,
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
