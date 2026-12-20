# Production readiness — Phase 5 (honest status)

**Verdict: NOT production-ready.** The office is a working, tested prototype with a live-AI path, but the controls that make
a multi-user company system safe — real authentication, server-enforced roles, persistent private storage, verified backups —
are **not implemented**. Do not put confidential company documents or real project data into it yet.

## Classification of every Phase-5 feature

| Feature | Status | Notes |
|---|---|---|
| RBAC policy (5 roles, project membership, agent restrictions, separation of duties) | **IMPLEMENTED AND TESTED** (as logic) | `src/platform/rbac.js`, `tests/platform.test.js`. **Not enforced by any server yet.** |
| Server-side enforcement of roles / project isolation | **NOT IMPLEMENTED** | needs Supabase Auth + RLS write policies (draft has read policies only) |
| Login / logout / password reset / sessions | **CONFIGURATION REQUIRED** | optional Supabase login existed, then was switched off at the owner's request; password reset is Supabase's hosted flow, not built here |
| Real database schema | **IMPLEMENTED BUT NOT VERIFIED** | `supabase/drafts/001_phase5_core.sql` — **not applied, not run** (see `docs/MIGRATION_REPORT.md`) |
| App reads/writes the database | **NOT IMPLEMENTED** | tasks, documents, deliverables live in browser memory and are lost on reload |
| Project management (create/edit/archive/members) | **NOT IMPLEMENTED** (projects are demo config) | permissions for it exist in RBAC |
| Private document storage + signed URLs | **NOT IMPLEMENTED** | files stay in browser memory for the session; schema has `storage_path` ready |
| Duplicate detection, revision history, status | **IMPLEMENTED AND TESTED** (in-memory, Phase 3) | |
| Live AI execution service (timeouts, retries, usage, no silent fallback) | **IMPLEMENTED AND TESTED** with fake providers | the real OpenAI call path was exercised manually once; Claude path never run with a real key |
| Background jobs (queue, retry, timeout, dedupe, recovery) | **IMPLEMENTED AND TESTED** (in-process) | `src/platform/jobs.js`. The app's workflow still runs in the browser tab — **not** moved into the queue; no durable worker exists |
| Notifications (in-app) | **IMPLEMENTED AND TESTED** (derived from real state) | not persisted; read-state not saved |
| Monitoring metrics + alerts | **IMPLEMENTED AND TESTED** (logic) + dashboard | DB/storage/job health are `unknown` until those exist |
| Backup & disaster recovery | **NOT IMPLEMENTED / CONFIGURATION REQUIRED** | see Backup below — nothing is active |
| Security hardening | **PARTIAL** | see findings below |
| Env validation | **IMPLEMENTED AND TESTED** | `src/platform/envcheck.js`, `npm run check:env` |
| Environments (dev / staging / prod) | **CONFIGURATION REQUIRED** | only one Vercel project exists (production) |
| Deployment readiness | **PARTIAL** | health endpoint exists (`/api/health`); error monitoring not configured |
| Onboarding workflow | **NOT IMPLEMENTED** as UI | checklist below |
| Acceptance tests | **IMPLEMENTED AND TESTED** (unit/integration, fictional data) | no browser-automation, no load test, no real-database test |

## Architecture (what exists vs. what is planned)
```
Browser (Vite + React + three.js)   ← engine state, document store, calc registry, deliverables run HERE today
   │  POST /api/agent  (no login; Vercel Deployment Protection is the only gate)
Vercel function (server/agentHandler.js)  ← holds OPENAI_/ANTHROPIC_ keys; rate-limited per instance
   │
OpenAI / Anthropic APIs

Planned (not built): Supabase Auth → Postgres (RLS) + private Storage → job worker (Vercel cron / queue / n8n) → engine runs server-side.
```

## Security findings (prioritized)
| # | Severity | Finding | Action |
|---|---|---|---|
| 1 | **CRITICAL** | `/api/agent` has **no authentication**. Only Vercel Deployment Protection stops strangers from spending your AI credit. Removing it opens the endpoint to the internet. | Keep protection ON. Before opening the site: turn on login (`VITE_SUPABASE_*` + `SUPERVISOR_EMAILS`) — code exists in `server/auth.js` |
| 2 | **HIGH** | Roles and project isolation exist as policy code only; the browser can do anything the page's JS allows. Not a security boundary. | Enforce in Supabase RLS + server routes |
| 3 | **HIGH** | Per-instance, in-memory rate limit (`AGENT_CALLS_PER_10MIN`) — serverless instances do not share it. A brake, not a quota. | Use a shared store (Upstash/Supabase) or Vercel firewall rate limiting |
| 4 | **HIGH** | Public GitHub repo exposes agent instructions, workflow and demo data. No secrets are committed (`.env` ignored; `.env.example` has placeholders). | Make the repo private before real use |
| 5 | MEDIUM | Prompt injection: uploaded text is flagged (`detectInjection`) and sent as clearly-labelled data, with a system rule not to obey it — but no model-level guarantee. Findings still need evidence checks and human approval. | Keep human approval; add output filters later |
| 6 | MEDIUM | Uploads are parsed in the browser: size/page limits (50 MB / 400 pages) and type checks exist; **no malware scanning**, no server-side validation. | Server-side validation + scanning before storage |
| 7 | MEDIUM | Audit logs are in memory (frozen objects) — lost on reload. Draft schema makes `activity_logs` append-only. | Persist (needs migration) |
| 8 | LOW | Dev-only dependency advisory: `esbuild`/`vite` dev server (`npm audit`: 1 moderate + 1 "critical" both from the vite→esbuild chain). **Production dependencies: 0 vulnerabilities.** Fix = Vite major upgrade (breaking), not done. | Plan a Vite upgrade; never expose `npm run dev` to a network |
| 9 | INFO | CSRF: the API is JSON POST with no cookies → not applicable now; revisit if cookie sessions are added. XSS: React escapes by default; generated print HTML escapes all content (tested). SQL injection: no SQL is built from user input in the app. | — |

## Backup & disaster recovery (PLAN — nothing below is active or verified)
- **Database:** enable Supabase point-in-time recovery / daily backups on a paid plan; today's project is on the default plan. Retention proposal: daily × 14, weekly × 8, monthly × 12. *Not configured.*
- **Documents:** storage bucket (not created) to be mirrored nightly to a second location. *Not configured.*
- **Config without secrets:** `src/config/*`, `src/agents/*`, workflow and `.env.example` are in git → recoverable from GitHub. Secrets are NOT in git: keep them in a password manager.
- **Recovery drill (must be done once before real use):** restore the latest backup into a new Supabase project, point staging at it, run `npm test` + a task, record the time taken. *Never performed.*
- **Migration rollback:** transactional apply + pre-migration backup (see MIGRATION_REPORT).
- **Known limitation:** today there is no data to back up — task and document state live only in the browser.

## Environment variables
| Name | Where | Needed for | Public? |
|---|---|---|---|
| `OPENAI_API_KEY` | Vercel env / local `.env` | live OpenAI agents | **secret** |
| `OPENAI_MODEL_STRONG`, `OPENAI_MODEL_FAST` | same | model tiers | no |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | same | live Claude agents | **secret** |
| `AGENT_CALLS_PER_10MIN`, `AGENT_PROVIDER_OVERRIDE` | same | rate/provider control | no |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | build-time | optional login | public by design |
| `SUPERVISOR_EMAILS` | server | who may call the agent when login is on | no |
| `VERCEL_TOKEN` | local `.env` only | CLI deploys | **secret** |
Validate with `npm run check:env` (names only, never values).

## Deployment checklist (do NOT run automatically)
1. `npm test` and `npm run build` pass.
2. `npm run check:env` → no missing items for the target environment.
3. Vercel Deployment Protection is ON (or login enabled + `SUPERVISOR_EMAILS` set).
4. Create a **staging** Vercel project/Supabase project; deploy there first; run one full task.
5. Review `docs/MIGRATION_REPORT.md`; give explicit written authorization; confirm backup; apply to staging, then production.
6. `GET /api/health` returns the expected providers.
7. Rollback = Vercel "Promote previous deployment" (instant) + database restore if a migration ran.

## Onboarding checklist (manual today)
Create the company workspace → create users in Supabase Auth → assign roles (`user_roles`) → create projects + codes → add members → upload documents → enable agents per project → verify provider (`npm run check:live`) → run one test workflow → confirm supervisor approval works. **No onboarding UI exists.** Import template for old data: not provided; nothing is imported automatically.

## Known limitations
Single browser tab holds all state; no multi-user; no persistence; no real-time sync; DWG/RVT need an external parser; PDF export is browser "Save as PDF" (no server-generated PDF, Arabic shaping untested in a headless renderer); monitoring has no external error tracker.
