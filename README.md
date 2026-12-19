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

## Access control (no login by default)

The app has **no in-app login by default**. Who can reach it is decided by **Vercel Deployment Protection** (Project → Settings → Deployment Protection, *Vercel Authentication*): only people signed in to your Vercel team can open the site or call `/api/agent`. **Keep it ON.** If you switch it off, the site and the agent endpoint become public and anyone can spend your OpenAI balance.

Extra brake: `/api/agent` allows at most 120 model calls per 10 minutes per server instance (`AGENT_CALLS_PER_10MIN` to change). It is a safety net, not a quota (each serverless instance counts separately).

### Optional: in-app supervisor login (Supabase)

The code for a login screen is included but dormant. Turn it on by setting `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `SUPERVISOR_EMAILS` (then redeploy). With it on:

- `/api/agent` accepts only a valid Supabase session whose **confirmed** email is in `SUPERVISOR_EMAILS` (server-side). Everyone else gets 401/403 and `/api/health` reports no live agents.
- Accounts are created by you in Supabase (**Authentication → Users → Add user**, *Auto Confirm*). There is no sign-up screen; also switch off *Allow new users to sign up*.

Files: `server/auth.js`, `src/lib/supabase.js`, `src/ui/AuthGate.jsx`, `src/ui/Login.jsx`.

## Later phases (structure already fits)

- **Supabase:** persist `tasks`, `activity`, `documents`, `deliverables` (replace the in-memory arrays in `WorkflowEngine`; the tables and RLS already exist), Storage for attachments (the request form currently records file names only). Add a `tenant_id` for multi-client.
- **Orchestration:** run `execute()` stages in n8n/queue workers; the engine becomes a thin state machine fed by events.
- **Deploy:** `npm run build` → Vercel (static site + serverless function for the agent endpoint).
