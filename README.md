# المكتب الفني الذكي — AI Technical Office (Phase 1)

A 3D "technical office" where a team of AI engineer agents processes requests through a fixed workflow, and **you (the Technical Supervisor)** give the final approval. Arabic / RTL interface. Brand: *The First* (placeholder palette).

> **Status:** simulated by default (all work canned, data fictional, badge DEMO · SIMULATED). With an OpenAI key on the server it switches to live agents (see below). Demo data stays fictional either way.

## Run

```powershell
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

## How it works

```
src/config/      ← your data (edit these, no code changes)
src/engine/      ← workflow engine + executors (all business logic and state)
src/scene/       ← three.js office (reads engine state only)
src/ui/          ← React dashboard (reads engine state, calls engine actions)
```

The engine owns all state. The 3D scene and UI subscribe to it (`engine.subscribe/getState`) and call a few actions: `createTask`, `approve`, `requestRevision`, `reject`, `chat`, `requestReview`, `setSpeed`.

## Editing the config files

| File | What to change |
|---|---|
| `src/config/brand.js` | Company name, product name, **colors** (published as CSS variables and read by the 3D scene), status colors. Logo: replace `LogoMark` in `src/ui/TopBar.jsx` with your SVG/`<img>`. |
| `src/config/rooms.js` | Rooms: `id, name, kind, position{x,z}, size{w,d}, color`. Keep rooms in a grid with ≤ 2 units gap — touching rooms get a doorway automatically. `kind: 'boardroom' \| 'command'` adds special furniture. |
| `src/config/agents.js` | Agents: `id, short, name, title, room, discipline, color, responsibilities, instructions`. `room` must match a room id. Desks are laid out automatically (max ~3 per room looks best). `instructions` is the placeholder system prompt for the real model. |
| `src/config/services.js` | Service types: `primary`, `supporting` (agent ids), `deliverable` name, `prefix` (document code), `acceptance` criteria, `standards`. |
| `src/config/workflow.js` | The 12 stages, who acts (`agent`, `primary`, `supporting`, `human`), where they work (`desk`, a room id, `primaryDesk`), simulated `duration`, `revisionTarget`, `maxRevisionLoops`. |
| `src/config/demo.js` | **Fictional** clients, projects (with project codes), priorities and the seeded document library. |
| `src/engine/executors/simulatedContent.js` | The canned text per stage/service for the demo. New services fall back to generic text until you add entries. |
| `src/i18n/ar.js` | Shared UI strings (Arabic only for now). |

Document numbers: `<PROJECT>-TEC-<PREFIX>-<0001>` + `Rev A`, `Rev B`… (the revision letter advances when the supervisor requests a revision).

## Supervisor decisions

The workflow pauses at **اعتماد المشرف الفني**. You can preview the draft deliverable, then:
- **اعتماد** → document control issues the numbered deliverable (download as Markdown).
- **طلب تعديل** → loops back to the revision stage once (`maxRevisionLoops`), re-runs compliance, comes back to you as the next Rev.
- **رفض** → the task ends; nothing is issued.

## Real agents (OpenAI now, Claude later)

The app auto-detects a key on the **server** (never in the browser):

```powershell
copy .env.example .env     # then put your key in OPENAI_API_KEY=...
npm run dev
```

- **No key →** fully simulated (badge: DEMO · SIMULATED).
- **Key present →** badge turns to `LIVE · OPENAI`. Analytical stages (scope, governance, execution, collaboration, review, revision, compliance) and agent Chat run on the model. Mechanical stages (`llm: false` in `workflow.js`: intake, retrieval, assignment, issuance) use built-in text to save credit.
- **Per agent:** `provider` and `tier` in `agents.js` (`strong` → `OPENAI_MODEL_STRONG`, `fast` → `OPENAI_MODEL_FAST`; optional `model` override). QA/QC, governance, architectural, structural, MEP, contracts are `strong`; the rest `fast`.
- **Safety:** max 40 model calls per task (`RoutingExecutor`); any failed or over-budget call falls back to simulated text and is labelled "(محاكاة — …)" in the stepper and deliverable.
- **Important limit:** the model currently sees only the request text and document *names/codes*, not file contents, so findings are preliminary and it is told not to invent measurements or drawing numbers. Reading real files (PDF/DWG text) is the next step.
- **Claude later:** set `provider: 'anthropic'` on an agent and implement that branch in `server/agentHandler.js` (`ANTHROPIC_API_KEY`). The client doesn't change. Note the Claude API is billed per use, separate from a Claude Code subscription.

Files: `server/agentHandler.js` (prompts + provider calls), `server/vitePlugin.js` (dev), `api/agent.js` + `api/health.js` (Vercel), `src/engine/executors/RoutingExecutor.js` and `RemoteExecutor.js`. `ClaudeExecutor.js` is now just a reference stub.

## Supervisor login (Supabase)

When `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are set, the app shows a sign-in screen and the agent endpoint is locked:

- `/api/agent` accepts only a valid Supabase session whose **confirmed** email is in `SUPERVISOR_EMAILS` (comma-separated, server-side only). Everyone else gets 401/403 and `/api/health` reports no live agents, so they only ever see simulated mode.
- Accounts are created by you in Supabase (**Authentication → Users → Add user**, tick *Auto Confirm*). There is no sign-up screen. Also switch off **Allow new users to sign up** in Supabase (Authentication → Sign In / Providers); the allowlist already protects your OpenAI credit even if you don't.
- On Vercel the gate **fails closed**: with no Supabase env, every call is refused. Locally, with no Supabase env, login is skipped so `npm run dev` just works.
- Set `SUPERVISOR_EMAILS` and `OPENAI_API_KEY` in Vercel → Settings → Environment Variables, then redeploy.

Files: `server/auth.js`, `src/lib/supabase.js`, `src/ui/AuthGate.jsx`, `src/ui/Login.jsx`.

## Later phases (structure already fits)

- **Supabase:** persist `tasks`, `activity`, `documents`, `deliverables` (replace the in-memory arrays in `WorkflowEngine`; the tables and RLS already exist), Storage for attachments (the request form currently records file names only). Supervisor login is done (see above). Add a `tenant_id` for multi-client.
- **Orchestration:** run `execute()` stages in n8n/queue workers; the engine becomes a thin state machine fed by events.
- **Deploy:** `npm run build` → Vercel (static site + serverless function for the agent endpoint).

## Phase 2 — specialized agents (local, not deployed)

- **13 agents, each a folder** `src/agents/<folder>/` with `agent.js` (profile) and `instructions.md` (its own system prompt). Details: [docs/AGENTS.md](docs/AGENTS.md).
- **Chief plans every task** (disciplines, capabilities, missing information, evidence level) → [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Controlled collaboration** between agents (budgets, loop prevention, escalation to the supervisor).
- **Structured 12-section reports** with evidence checking: a finding is "supported" only if it cites a document whose content was really available.
- **OpenAI and Claude** providers behind one backend endpoint. Every agent defaults to OpenAI; Claude is opt-in (`ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL`, then `provider: 'anthropic'` per agent or `AGENT_PROVIDER_OVERRIDE=anthropic`).
- **Knowledge bases** are interfaces only (empty) → [docs/KNOWLEDGE.md](docs/KNOWLEDGE.md).
- **Tests:** `npm test` (fictional data only). **Free pre-flight check:** `npm run check:live`.

### Activating live mode safely
1. `npm test` and `npm run build` must pass.
2. Put keys in `.env` (never commit it). `npm run check:live` must print "Ready" (it makes no billable generation call).
3. Keep Vercel Deployment Protection ON — the endpoint has no login of its own, so anyone who can open the site can spend your credit.
4. Run one task locally and read the "Execution log" table in the deliverable: every stage shows its source (live / simulated / fallback).
5. Only then add the same variables in Vercel and redeploy. The badge reads **LIVE · AI AGENT** only when a provider is configured and every instruction file is valid; otherwise it stays **DEMO · SIMULATED**.

### Attachments, voice, meetings, export
Uploads (images, PDF, Word/Excel/CAD text), voice notes, meetings with one/selected/all agents (address one by name), camera self-view, and export to Word / Excel / DXF. Legacy `.doc`/`.xls` and binary CAD (DWG, STEP, IGES, STL) can be imported as metadata only and cannot be exported.

---

## Phases 3–6 (local work — see the docs for honest status)

| Phase | What | Docs |
|---|---|---|
| 3 | Document intelligence: PDF/OCR/Excel/DOCX processing, knowledge collections, permission-aware retrieval with citations, revision comparison | `docs/DOCUMENTS.md` |
| 4 | Execution layer: LIVE failures **halt** (retry / demo / cancel — never silently simulated), lifecycle view, BLOCKED inputs, 9 quality gates, deterministic calculation registry, Excel/printable-PDF deliverables | `src/engine/lifecycle.js`, `qualityGates.js`, `src/calc/`, `src/deliverables/` |
| 5 | Production **groundwork**: RBAC policy, job queue, notifications, monitoring, env check, DRAFT SQL migration (not applied) | `docs/PRODUCTION.md`, `docs/MIGRATION_REPORT.md` |
| 6 | Intelligence logic: issues/patterns, scorecards, risks, forecasts, lessons, recommendations, instruction-change workflow, reports | `docs/INTELLIGENCE.md` |

Run: `npm test` (all logic, fictional data) · `npm run build` · `npm run check:env` · `npm run dev`.
**Not production-ready** — read `docs/PRODUCTION.md` before using real data.
