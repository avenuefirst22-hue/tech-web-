# The 13 agents

Every agent is a folder under `src/agents/`:

```
src/agents/<folder>/agent.js         profile (editable data)
src/agents/<folder>/instructions.md  the agent's own system instructions (Arabic, editable)
src/agents/_shared/rules.md          rules prepended to EVERY agent's prompt
```

`src/config/agents.js` simply re-exports the roster, so older imports keep working.
**Editing instructions needs no code change** — edit the `.md` and restart the dev server. A missing, empty,
placeholder (`TODO`) or very short file is a configuration error: the server then refuses to go live
(see `npm run check:live`).

## Profile fields

`id, folder, name, short, title, role, discipline, color, room, provider, tier, responsibilities,
allowedTasks, restrictedTasks, requiredInputs, expectedOutputs, knowledgeSources, availableTools,
reviewChecklist, escalationRules[{when,to,action}], notes` — and `systemInstructions` is the loaded
`instructions.md` (+ shared rules), assembled on the server.

`allowedTasks` / `restrictedTasks` use the capability ids in `src/agents/capabilities.js`. A restriction always wins.
`final-approval`, `certify-engineering-work`, `sign-deliverable` are restricted for **every** agent (tests enforce it).

## Roster

| id | Agent | Tier | Does | Never |
|---|---|---|---|---|
| `chief` | Chief Technical Agent (orchestrator) | fast | intake, scope, plan & assignment, coordinates, reviews outputs, escalates | reviews drawings/BOQ/contracts itself; approves |
| `doccontrol` | Document Control | fast | document register, revisions, missing documents, numbering, issuance | judges technical content |
| `governance` | Governance & Compliance | strong | governance gate, compliance check, gaps, missing approvals, regulatory risk | cites a code/clause that was not provided; gives legal opinion |
| `arch` | Architectural | strong | architectural drawing review, dimensions/layout/doors/windows/finishes, coordination points | structural or MEP judgement; invents dimensions |
| `struct` | Structural | strong | structural documents & submittals, consistency, missing calculations | **invents calculations**, loads or reinforcement |
| `mep` | MEP (mechanical + electrical) | strong | MEP documentation review, coordination, missing design data | calculates loads/sizes; judges code compliance without a provided reference |
| `bim` | BIM Coordinator | fast | clash reports **when model/clash data is provided**, coordination between models | invents clashes (clash detection is not implemented) |
| `qs` | Quantity Surveyor | fast | BOQ review, quantity discrepancies, measurement assumptions | **invents quantities**, prices |
| `cost` | Cost Control | fast | cost comparison, budget deviation | invents figures; measures quantities |
| `planning` | Planning & Scheduling | fast | schedule review, dependencies, delay risk | invents dates, durations or critical paths |
| `contracts` | Contracts | strong | contractual obligations, variations/claims, **only from provided clauses** | legal opinions; quotes FIDIC from memory |
| `procurement` | Procurement | fast | supplier-offer comparison, missing specifications | invents prices, lead times or approvals |
| `qaqc` | QA/QC | strong | technical review against acceptance criteria, nonconformities, inspection checklists | accepts claims without evidence; approves |

`strong` / `fast` map to `OPENAI_MODEL_STRONG` / `OPENAI_MODEL_FAST`. These instructions are initial role
definitions, **not** substitutes for approved company procedures or engineering codes.

## Changing the roster (needs the supervisor's approval)

- **Edit an agent:** change its `agent.js` / `instructions.md`.
- **Add one:** new folder with `agent.js` + `instructions.md`, import it in `src/agents/index.js`, give it a room in `rooms.js`, use it in `services.js` (`primary`/`supporting` + `assignments`).
- **Remove one:** reverse of the above; `npm test` tells you what still references it.
- **Split MEP into Mechanical and Electrical:** copy `src/agents/mep/` into `mechanical/` and `electrical/`, give each its own `id`, `room`, `instructions.md`, `allowedTasks` and `knowledgeSources` (`kb.mep.mechanical` / `kb.mep.electrical`, reserved in `config/knowledge.js`), register both in `src/agents/index.js`, replace `mep` in `services.js`, and add the spoken names in `src/engine/addressing.js`. No engine, UI or 3D code changes.

## Collaboration

Specialists may ask each other questions during the *Coordination* stage (and a request can come from the execution stage). Kinds: `info`, `clarification`, `conflict`, `share`.

All requests go through `CollaborationBroker` (limits in `config/workflow.js → collaboration`):

- both agents must be on the task (the service's agents + at most two the request text names);
- no self-requests, no empty/over-long questions, no repeated question;
- at most **2 messages between the same pair**, **2 rounds**, **10 messages per task** — the budgets live for the whole task, revisions included;
- anything refused for budget/loop reasons, any answer with `resolved: false`, and any failed live answer is **escalated to the supervisor** (never silently dropped, never invented).

The requester walks to the other agent's desk (3D scene), a bubble shows the question, the answer is logged, and everything appears in the task (`Agent collaboration`), the activity feed and the deliverable.

## Claude (Anthropic) integration

- **Where:** `server/providers/anthropic.js` (official `@anthropic-ai/sdk`), reached only through `/api/agent`. The browser never has a key.
- **Env:** `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (**not hard-coded** — you choose it), optional `ANTHROPIC_TIMEOUT_MS`, `ANTHROPIC_MAX_RETRIES`, `ANTHROPIC_MAX_TOKENS`, `ANTHROPIC_EFFORT`.
- **Per agent:** each agent's own `instructions.md` (+ shared rules + profile) is its system prompt; only that task's relevant documents are sent.
- **Structured output:** JSON schema (`report.js`) via `output_config.format`; the reply is validated and evidence-checked on the server.
- **Reliability:** per-attempt timeout; retries only for recoverable errors (408/409/429/5xx/overloaded/network) with exponential backoff that honours `retry-after`; `refusal` and truncated output are surfaced as errors; token usage is returned on every call and summed per task.
- **Errors reach the UI** as a labelled simulated fallback + an API-error count; keys are scrubbed from every error message.
- **Not auto-activated:** every agent defaults to `provider: 'openai'`. Claude runs only for agents you switch (`provider: 'anthropic'` in their `agent.js`) or for all agents with `AGENT_PROVIDER_OVERRIDE=anthropic`. A Claude key without a model, or without switching an agent, activates nothing.
- **Not used:** the Claude Code CLI is not part of the runtime.
