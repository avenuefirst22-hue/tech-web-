// ─────────────────────────────────────────────────────────────
// The fixed workflow every task follows. Edit names / durations / actors.
//   actor:
//     { agent: 'id' }   a fixed agent
//     { primary: true } the service's primary agent (services.js)
//     { supporting: true } all supporting agents of the service
//     { human: true }   the Technical Supervisor (pauses for a decision)
//   duration: simulated milliseconds at 1× (SimulatedExecutor only)
//   room:  where the actor goes while acting. 'desk' = stays at own desk,
//          a room id = walks there, 'primaryDesk' = visits the primary agent.
//   llm: false  → mechanical stage, always uses the built-in text (saves model calls)
//   needs: capability (src/agents/capabilities.js) an actor must hold to do this stage.
//          '$assignment' = whatever the service assigns that agent (services.js `assignments`).
//   revisionTarget: stage that a supervisor "request revision" loops back to.
// ─────────────────────────────────────────────────────────────

export const stages = [
  { id: 'intake', llm: false,     name: 'استلام الطلب',          needs: 'intake-request', actor: { agent: 'chief' },      room: 'desk',        duration: 3000, kind: 'work' },
  { id: 'scope',      name: 'تحديد النطاق',          needs: 'define-scope', actor: { agent: 'chief' },      room: 'desk',        duration: 4000, kind: 'work' },
  { id: 'retrieval', llm: false,  name: 'استرجاع الوثائق',       needs: 'manage-documents', actor: { agent: 'doccontrol' }, room: 'desk',        duration: 4500, kind: 'work' },
  { id: 'governance', name: 'بوابة الحوكمة',         needs: 'compliance-gate', actor: { agent: 'governance' }, room: 'desk',        duration: 4000, kind: 'review' },
  { id: 'assignment', llm: false, name: 'إسناد المهمة',          needs: 'assign-tasks', actor: { agent: 'chief' },      room: 'desk',        duration: 3000, kind: 'work' },
  { id: 'execution',  name: 'التنفيذ التخصصي',       needs: '$assignment', actor: { primary: true },       room: 'desk',        duration: 7000, kind: 'work' },
  { id: 'collaboration', name: 'التعاون بين التخصصات', needs: '$assignment', actor: { supporting: true },  room: 'boardroom',   duration: 6000, kind: 'collab' },
  { id: 'review',     name: 'المراجعة الفنية',       needs: 'technical-review', actor: { agent: 'qaqc' },       room: 'primaryDesk', duration: 5000, kind: 'review' },
  { id: 'revision',   name: 'التعديل والمعالجة',     needs: '$assignment', actor: { primary: true },       room: 'desk',        duration: 4500, kind: 'work' },
  { id: 'compliance', name: 'فحص الامتثال',          needs: 'compliance-gate', actor: { agent: 'governance' }, room: 'desk',        duration: 4000, kind: 'review' },
  { id: 'supervisor', name: 'اعتماد المشرف الفني',   actor: { human: true },        room: 'desk',        duration: 0,    kind: 'approval' },
  { id: 'issuance', llm: false,   name: 'إصدار المخرج',          needs: 'issue-documents', actor: { agent: 'doccontrol' }, room: 'desk',        duration: 3000, kind: 'work' },
];

// Where "Request Revision" sends the task back to.
export const revisionTarget = 'revision';
// How many supervisor-requested revision loops are allowed per task.
export const maxRevisionLoops = 1;

// ── collaboration & orchestration limits (see src/engine/collaboration.js) ──
export const collaboration = {
  maxRounds: 2,        // request → answer → (one follow-up round) → escalate
  maxMessages: 10,     // total agent-to-agent messages per task
  maxPerPair: 2,       // messages between the same two agents (either direction)
  maxQuestionChars: 400,
};
// Extra disciplines the Chief may pull in because the request text names them.
export const maxExtraConsultants = 2;
