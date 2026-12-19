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
//   revisionTarget: stage that a supervisor "request revision" loops back to.

export const stages = [
  { id: 'intake', llm: false,     name: 'استلام الطلب',          actor: { agent: 'chief' },      room: 'desk',        duration: 3000, kind: 'work' },
  { id: 'scope',      name: 'تحديد النطاق',          actor: { agent: 'chief' },      room: 'desk',        duration: 4000, kind: 'work' },
  { id: 'retrieval', llm: false,  name: 'استرجاع الوثائق',       actor: { agent: 'doccontrol' }, room: 'desk',        duration: 4500, kind: 'work' },
  { id: 'governance', name: 'بوابة الحوكمة',         actor: { agent: 'governance' }, room: 'desk',        duration: 4000, kind: 'review' },
  { id: 'assignment', llm: false, name: 'إسناد المهمة',          actor: { agent: 'chief' },      room: 'desk',        duration: 3000, kind: 'work' },
  { id: 'execution',  name: 'التنفيذ التخصصي',       actor: { primary: true },       room: 'desk',        duration: 7000, kind: 'work' },
  { id: 'collaboration', name: 'التعاون بين التخصصات', actor: { supporting: true },  room: 'boardroom',   duration: 6000, kind: 'collab' },
  { id: 'review',     name: 'المراجعة الفنية',       actor: { agent: 'qaqc' },       room: 'primaryDesk', duration: 5000, kind: 'review' },
  { id: 'revision',   name: 'التعديل والمعالجة',     actor: { primary: true },       room: 'desk',        duration: 4500, kind: 'work' },
  { id: 'compliance', name: 'فحص الامتثال',          actor: { agent: 'governance' }, room: 'desk',        duration: 4000, kind: 'review' },
  { id: 'supervisor', name: 'اعتماد المشرف الفني',   actor: { human: true },        room: 'desk',        duration: 0,    kind: 'approval' },
  { id: 'issuance', llm: false,   name: 'إصدار المخرج',          actor: { agent: 'doccontrol' }, room: 'desk',        duration: 3000, kind: 'work' },
];

// Where "Request Revision" sends the task back to.
export const revisionTarget = 'revision';
// How many supervisor-requested revision loops are allowed per task.
export const maxRevisionLoops = 1;
