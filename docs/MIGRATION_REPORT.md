# Migration report — Phase 5 core schema (DRAFT, NOT APPLIED)

**Status:** nothing has been applied to any Supabase project. This report exists so a human can authorize (or refuse) the migration.

## What the draft does
File: `supabase/drafts/001_phase5_core.sql` — **additive only**.
- Creates: departments, profiles, user_roles, extra_grants, projects, project_members, project_agents, agents, workflows, knowledge_collections, documents, document_revisions, eng_tasks, task_dependencies, task_stages, findings, calculations, deliverables_v2, approvals, comments, activity_logs, notifications, integration_settings, jobs.
- Adds: uuid keys, foreign keys, indexes, `created_at/updated_at` (+ trigger), RLS enabled on every table, append-only audit (no UPDATE/DELETE grant on `activity_logs`), duplicate-detection unique key on `(document_id, sha256)`, a unique index preventing two live jobs with the same dedupe key.
- Drops / overwrites: **nothing**.

## Known problems you must resolve before applying
1. **Name clash:** the live project already has `tasks`, `activity`, `documents`, `deliverables` (created earlier, RLS = own rows). The draft's `documents` collides with the existing table → rename (e.g. `eng_documents`) or decide to retire the old one. The old tables were **not re-inspected for this report** (no connection to the account was made); a human must read the live schema first.
2. **RLS is incomplete:** only SELECT policies exist (members/supervisor, own notifications, own profile). INSERT/UPDATE/DELETE are default-deny until write policies are written and tested on staging.
3. **Not executed anywhere:** the SQL has not been run against a database, so syntax/semantic errors are possible.
4. **No data migration:** existing rows (if any) are not moved. Nothing imports old company data automatically.
5. **Roles:** `app_role` is an enum; adding roles later needs `alter type … add value`.

## Authorization needed (explicit, in writing in the chat)
- Which project/environment to apply to (recommend **staging first**).
- Decision on the name clash (item 1).
- Backup confirmed before applying (see docs/PRODUCTION.md → Backup).

## Rollback
The draft is one transaction (`begin … commit`): a failure rolls back automatically. After a successful apply, rollback = restore from the pre-migration backup, or a reviewed `down` script (not written — it would drop tables, so it must be written and approved separately).
