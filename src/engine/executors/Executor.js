// ─────────────────────────────────────────────────────────────
// Executor interface. The engine only talks to this contract, so swapping
// SimulatedExecutor → ClaudeExecutor requires no change to the engine,
// the 3D scene or the UI.
//
//   executor.simulated : boolean        → drives the "DEMO · SIMULATED" label
//
//   await executor.execute(input) → { summary, output }
//     input = {
//       task, stage, stageIndex,
//       actors,        // agent configs acting at this stage
//       primary,       // primary agent config of the service
//       supporting,    // supporting agent configs
//       service, project, client, priority,
//       previous,      // { [stageId]: { summary, output } } of earlier stages
//       documents,     // library documents visible to the agent
//       docInfo,       // { docNo, rev } at the issuance stage
//       supervisorNote,// text if the supervisor requested a revision
//       ctx: { wait(ms), say(agentId, text) }   ← drive timing and speech bubbles
//     }
//       plan,          // the Chief's plan (orchestrator.js) — disciplines, missing info
//     summary : one line shown in the stepper / activity feed
//     output  : Markdown fragment inserted into the deliverable
//     Optional extras the engine understands:
//       source   : 'live' | 'simulated' | 'fallback'   (never label simulated output as live)
//       reports  : [{ agentId, report }]   structured 12-section reports (engine/report.js)
//       requests : [{ from, to, kind, question, reason }]   agent-to-agent requests (collab stage)
//       usage    : { inputTokens, outputTokens }, provider, model
//       error    : { message, code }       set when a live call failed and text was substituted
//
//   await executor.reply({ agent, message, task }) → string   (agent Chat)
//   await executor.answer({ req, task, documents, ctx }) → { answer, resolved, followUp, source, usage? }
//        (an agent answering another agent's request; the engine's CollaborationBroker
//         decides who may ask whom and how often)
// ─────────────────────────────────────────────────────────────

export class Executor {
  get simulated() { return true; }
  // eslint-disable-next-line no-unused-vars
  async execute(input) { throw new Error('execute() not implemented'); }
  // eslint-disable-next-line no-unused-vars
  async reply(input) { throw new Error('reply() not implemented'); }
  // eslint-disable-next-line no-unused-vars
  async answer(input) { return { answer: 'هذا المنفذ لا يدعم التعاون بين الوكلاء.', resolved: false, followUp: '', source: 'simulated' }; }
}
