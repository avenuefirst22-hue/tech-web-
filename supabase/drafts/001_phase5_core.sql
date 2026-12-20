-- ════════════════════════════════════════════════════════════════════
-- DRAFT — NOT APPLIED. NOT SYNTAX-CHECKED AGAINST A DATABASE.
-- Phase 5 core schema for the AI Technical Office. See docs/MIGRATION_REPORT.md.
-- Rules followed: additive only (no DROP / no destructive ALTER), stable uuid ids, FKs, indexes,
-- created_at/updated_at, RLS on every table. The four tables created earlier
-- (tasks, activity, documents, deliverables) are NOT touched here: section 9 lists how to reconcile them
-- after a human reviews the live schema. Apply to STAGING first, never straight to production.
-- ════════════════════════════════════════════════════════════════════
begin;

create extension if not exists pgcrypto;

create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- 1. identity ---------------------------------------------------------
create type public.app_role as enum ('supervisor','engineer','doc_controller','management','admin');

create table public.departments (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null, department_id uuid references public.departments(id),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null, granted_by uuid references public.profiles(id), granted_at timestamptz not null default now(),
  primary key (user_id, role));

create table public.extra_grants (            -- explicit widening of a role (e.g. management may approve), set by admin only
  user_id uuid not null references public.profiles(id) on delete cascade, permission text not null,
  granted_by uuid not null references public.profiles(id), granted_at timestamptz not null default now(),
  primary key (user_id, permission));

-- 2. projects ---------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(), code text not null unique check (code ~ '^[A-Z0-9]{2,8}$'),
  name text not null, client text, status text not null default 'active' check (status in ('active','archived')),
  disciplines text[] not null default '{}', created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_by uuid references public.profiles(id), created_at timestamptz not null default now(),
  primary key (project_id, user_id));
create index on public.project_members (user_id);

create table public.project_agents (          -- which engineering agents are available on a project
  project_id uuid not null references public.projects(id) on delete cascade, agent_id text not null,
  enabled boolean not null default true, primary key (project_id, agent_id));

-- 3. agents & workflows ----------------------------------------------
create table public.agents (
  id text primary key, name text not null, discipline text not null, provider text, model_tier text,
  instructions_version int not null default 1, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table public.workflows (
  id text primary key, service_id text not null, version int not null default 1, definition jsonb not null,
  created_at timestamptz not null default now(), unique (service_id, version));

-- 4. documents & knowledge -------------------------------------------
create table public.knowledge_collections (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  discipline text not null, unique (project_id, discipline));

create table public.documents (  -- NOTE: name clashes with the existing table; use `eng_documents` if reconciliation says so (see section 9)
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete restrict,
  collection_id uuid references public.knowledge_collections(id), discipline text not null, doc_type text not null,
  document_number text, title text not null, source text, approval_status text not null default 'unknown'
    check (approval_status in ('draft','under_review','approved','rejected','superseded','unknown')),
  restricted boolean not null default false, archived boolean not null default false,
  created_by uuid references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.documents (project_id, discipline);
create index on public.documents (project_id, document_number);

create table public.document_revisions (   -- a newer revision never replaces an older one
  id uuid primary key default gen_random_uuid(), document_id uuid not null references public.documents(id) on delete restrict,
  revision text not null, storage_path text not null, sha256 text not null, bytes bigint not null check (bytes > 0),
  mime text not null, status text not null default 'uploaded', page_count int, warnings jsonb not null default '[]',
  uploaded_by uuid references public.profiles(id), created_at timestamptz not null default now(),
  unique (document_id, revision), unique (document_id, sha256));   -- duplicate detection
create index on public.document_revisions (document_id);

-- 5. work -------------------------------------------------------------
create table public.eng_tasks (
  id uuid primary key default gen_random_uuid(), code text not null unique, project_id uuid not null references public.projects(id) on delete restrict,
  service_id text not null, priority text not null default 'normal', status text not null, lifecycle text not null,
  request jsonb not null, mode text check (mode in ('live','demo')), created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.eng_tasks (project_id, status);

create table public.task_dependencies (
  task_id uuid not null references public.eng_tasks(id) on delete cascade, depends_on uuid not null references public.eng_tasks(id) on delete restrict,
  primary key (task_id, depends_on), check (task_id <> depends_on));

create table public.task_stages (
  id uuid primary key default gen_random_uuid(), task_id uuid not null references public.eng_tasks(id) on delete cascade,
  stage_id text not null, agent_ids text[] not null default '{}', status text not null, source text, summary text,
  provider text, model text, input_tokens int, output_tokens int, started_at timestamptz, ended_at timestamptz,
  error jsonb, unique (task_id, stage_id));

create table public.findings (
  id uuid primary key default gen_random_uuid(), task_id uuid not null references public.eng_tasks(id) on delete cascade,
  agent_id text not null, severity text not null, statement text not null, recommendation text,
  evidence jsonb not null default '[]', supported boolean not null default false, created_at timestamptz not null default now());

create table public.calculations (
  id uuid primary key default gen_random_uuid(), task_id uuid references public.eng_tasks(id) on delete cascade,
  module_id text not null, module_version text not null, inputs jsonb not null, output jsonb, formula text not null,
  status text not null, verified_by uuid references public.profiles(id), verified_at timestamptz, executed_at timestamptz not null default now());

create table public.deliverables_v2 (
  id uuid primary key default gen_random_uuid(), task_id uuid not null references public.eng_tasks(id) on delete restrict,
  doc_no text not null, revision text not null, title text not null, markdown text not null, status text not null default 'pending',
  issued_at timestamptz, created_at timestamptz not null default now(), unique (doc_no, revision));

create table public.approvals (
  id uuid primary key default gen_random_uuid(), task_id uuid not null references public.eng_tasks(id) on delete restrict,
  decision text not null check (decision in ('approve','revise','reject')), note text,
  decided_by uuid not null references public.profiles(id), decided_at timestamptz not null default now());

create table public.comments (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id), task_id uuid references public.eng_tasks(id),
  finding_id uuid references public.findings(id), author uuid not null references public.profiles(id), body text not null, created_at timestamptz not null default now());

create table public.activity_logs (            -- append-only audit
  id bigint generated always as identity primary key, project_id uuid references public.projects(id), actor text not null,
  action text not null, subject text, detail jsonb, created_at timestamptz not null default now());
create index on public.activity_logs (project_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id), type text not null, task_id uuid references public.eng_tasks(id), link text,
  read_at timestamptz, created_at timestamptz not null default now());
create index on public.notifications (user_id, read_at);

create table public.integration_settings (    -- NEVER store secrets here: names/flags only; secrets live in env/secret manager
  key text primary key, value jsonb not null default '{}', updated_by uuid references public.profiles(id), updated_at timestamptz not null default now());

create table public.jobs (
  id uuid primary key default gen_random_uuid(), type text not null, dedupe_key text, status text not null default 'queued',
  attempts int not null default 0, max_attempts int not null default 3, error jsonb, payload_ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index jobs_dedupe on public.jobs (dedupe_key) where status in ('queued','running');

-- 6. triggers ---------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['departments','profiles','projects','agents','documents','eng_tasks','jobs'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', 'trg_'||t||'_upd', t);
  end loop; end $$;

-- 7. audit is append-only: nobody (not even admin through the API) can update/delete rows
revoke update, delete on public.activity_logs from anon, authenticated;

-- 8. RLS --------------------------------------------------------------
create or replace function public.has_role(r public.app_role) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.user_roles where user_id = auth.uid() and role = r) $$;
create or replace function public.is_member(p uuid) returns boolean language sql stable security definer set search_path = public as
$$ select public.has_role('supervisor') or exists (select 1 from public.project_members where project_id = p and user_id = auth.uid()) $$;

do $$ declare t text; begin
  foreach t in array array['departments','profiles','user_roles','extra_grants','projects','project_members','project_agents','agents','workflows','knowledge_collections','documents','document_revisions','eng_tasks','task_dependencies','task_stages','findings','calculations','deliverables_v2','approvals','comments','activity_logs','notifications','integration_settings','jobs'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

-- project-scoped reads (members + supervisor). Writes need role checks — TO BE COMPLETED AND TESTED on staging
create policy projects_read on public.projects for select to authenticated using (public.is_member(id));
create policy docs_read on public.documents for select to authenticated using (public.is_member(project_id));
create policy tasks_read on public.eng_tasks for select to authenticated using (public.is_member(project_id));
create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy profiles_self on public.profiles for select to authenticated using (id = auth.uid() or public.has_role('admin'));
-- (no insert/update/delete policies yet: default deny until they are written and tested)

-- 9. RECONCILIATION (manual, after reviewing the live schema):
--   existing: public.tasks, public.activity, public.documents, public.deliverables (RLS: own rows).
--   `documents` above would CLASH with the existing table → rename this one (e.g. eng_documents) before applying,
--   and decide whether to migrate/retire the old four. Nothing here moves or deletes their data.
commit;
