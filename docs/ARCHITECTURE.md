# Architecture (Phase 1 baseline + Phase 2 changes)

This is the inspection of the existing project that Phase 2 was built on, followed by what changed.
Phase 1 was **kept**: the 3D office, the dashboard, the 12-stage workflow, the approval flow and the
config-driven design are unchanged in behaviour.

## Layers (who may call whom)

```
 src/config/*          data only: rooms, services, workflow, brand, demo data, knowledge bases
 src/agents/*          one folder per agent: agent.js (profile) + instructions.md; capabilities, tools, permissions
 src/engine/*          WorkflowEngine (ALL state + logic), orchestrator, collaboration broker, report model, executors
 src/scene/*, src/ui/* read engine state and call engine actions — NO business logic
 server/*              Node only: loads instructions, builds prompts, calls providers, validates replies
 api/*                 Vercel functions (thin wrappers over server/agentHandler.js; dev uses server/vitePlugin.js)
```

## Existing pieces Phase 2 reused (inspected, not rewritten)

| Piece | Role |
|---|---|
| `WorkflowEngine` | immutable state + `subscribe`; runs the 12 stages; owns movement, speech bubbles, approvals, meetings |
| `SimClock` | all waits go through it so the 1×/2×/4× control works |
| `Executor` contract | `execute(input) → {summary, output}`, `reply()`; the engine never knows which implementation runs |
| `SimulatedExecutor` | canned fictional content, no network |
| `RoutingExecutor` | simulated unless the server reports a configured provider; labelled fallback on failure |
| `RemoteExecutor` | browser → `/api/agent`; sends ids and facts only, never a key |
| `documents.js` | numbering `PRJ-TEC-PREFIX-0001 Rev A` and the Markdown deliverable |
| Approval queue | `awaiting_approval` status + `approve / requestRevision / reject` |

## What Phase 2 added

| Area | Files |
|---|---|
| Agent profiles (14 fields each) | `src/agents/<folder>/agent.js`, `instructions.md`, `_shared/rules.md`, `define.js`, `capabilities.js`, `tools.js` |
| Permissions | `src/agents/permissions.js` (+ `needs` on every stage in `workflow.js`, `assignments` in `services.js`) |
| Orchestrator (Chief's plan) | `src/engine/orchestrator.js` |
| Collaboration | `src/engine/collaboration.js` (broker) + `runCollaboration` in the engine + `Executor.answer()` |
| Structured reports | `src/engine/report.js` (schema, manifest, evidence check, 12-section renderer) |
| Providers | `server/providers/{anthropic,openai,common}.js`, `server/agentHandler.js` |
| Real `ClaudeExecutor` | `src/engine/executors/ClaudeExecutor.js` (+ server provider) |
| Knowledge-base interface | `src/knowledge/*`, `src/config/knowledge.js` |
| Tests | `tests/*.test.js` (`npm test`) |

## One request, end to end

1. **New request** → `engine.createTask` → `planTask()` (Chief): disciplines + capability each, missing information, evidence level, permission check. Logged as a `plan` event.
2. **Each stage** → permission gate (`canPerform`) → `executor.execute()`.
   - Live: `RemoteExecutor` → `/api/agent` → `server/agentHandler.step`: re-derives the capability **on the server**, loads the agent's instruction file, builds the document manifest (D1…) from what actually arrived, calls the agent's provider, validates the JSON report, checks evidence, returns summary + readable report + usage.
   - Anything that fails → labelled simulated text (`source: 'fallback'`) + an API-error count. Nothing simulated is ever presented as real.
3. **Collaboration stage** → requests collected from the specialists → `CollaborationBroker` validates each (known participants, no repeats, pair/round/message budgets) → the requester walks to the other agent → `executor.answer()` → logged. Unresolved items and refused loops become **escalations**.
4. **Supervisor stage** → the engine awaits a decision. Only a human action resolves it (`approve(comment)`, `requestRevision(note)` once, `reject(note)`, plus `addComment`). All are stored on `task.decisions` / `task.comments` and appear in the deliverable.
5. **Issuance** → number + revision, deliverable with sources, human-decision list, collaboration log and token usage.

## Decisions and known limits

- **Review room:** the "reviewing" stage still walks QA/QC to the primary agent's desk (`room: 'primaryDesk'`) rather than a dedicated review room. That keeps the Phase 1 floor plan; changing it is one value in `workflow.js` if a review room is added to `rooms.js`.
- **MEP is one agent** (mechanical + electrical). It is documented as a limitation and prepared to split — see `docs/AGENTS.md`.
- **No agent has approval or signing power.** `final-approval`, `certify-engineering-work` and `sign-deliverable` exist only as forbidden capabilities and are asserted by tests for every agent.
- **Knowledge bases are empty.** Agents cannot cite codes or specifications that were not attached to the request.
- **Supabase persistence is not wired.** Tasks live in browser memory (as in Phase 1).
