-- =============================================================================
-- AI Task Manager: initial schema
-- =============================================================================
--
-- Security model
--   * Row Level Security is enabled on every table. Every policy scopes rows to
--     the calling user, auth.uid().
--   * Only the `authenticated` role is granted anything. `anon` has no access.
--   * Column-level privileges: clients may write only the columns a user is
--     meant to edit. Server-managed columns (user_id, completed_at, timestamps)
--     are filled in by defaults and triggers and cannot be forged by a client.
--   * AI extraction bookkeeping is written only through SECURITY DEFINER
--     functions. Users can read their own audit rows but cannot insert, edit
--     or delete them, so the rate limit built on those rows cannot be bypassed.
--   * Raw text submitted for AI extraction is never stored (privacy by design).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Enumerated types
-- -----------------------------------------------------------------------------
create type public.task_status as enum ('todo', 'in_progress', 'done');
create type public.task_priority as enum ('low', 'medium', 'high');
create type public.task_source as enum ('manual', 'ai');
create type public.ai_extraction_status as enum ('pending', 'succeeded', 'failed');


-- -----------------------------------------------------------------------------
-- ai_extractions: one row per AI extraction request (metadata only)
-- -----------------------------------------------------------------------------
create table public.ai_extractions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status        public.ai_extraction_status not null default 'pending',
  input_chars   integer not null check (input_chars between 1 and 20000),
  model         text check (char_length(model) <= 100),
  task_count    integer check (task_count >= 0),
  latency_ms    integer check (latency_ms >= 0),
  input_tokens  integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  error_code    text check (char_length(error_code) <= 64),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,

  constraint ai_extractions_completed_matches_status
    check ((status = 'pending') = (completed_at is null))
);

comment on table public.ai_extractions is
  'Audit log of AI task extractions. Stores metadata only, never the submitted text. Used for observability, cost tracking and per-user rate limiting.';

-- Serves both "my recent extractions" and the rolling-window rate-limit count.
create index ai_extractions_user_created_idx on public.ai_extractions (user_id, created_at desc);


-- -----------------------------------------------------------------------------
-- tasks
-- -----------------------------------------------------------------------------
create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 200),
  description   text check (char_length(description) <= 2000),
  status        public.task_status not null default 'todo',
  priority      public.task_priority not null default 'medium',
  due_date      date,
  completed_at  timestamptz,
  source        public.task_source not null default 'manual',
  extraction_id uuid references public.ai_extractions (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- completed_at is present exactly when the task is done (maintained by trigger).
  constraint tasks_completed_at_matches_status
    check ((status = 'done') = (completed_at is not null)),
  -- Only AI-sourced tasks may point at an extraction.
  constraint tasks_extraction_requires_ai_source
    check (extraction_id is null or source = 'ai')
);

comment on table public.tasks is 'User tasks. Each row is private to its owner (RLS).';
comment on column public.tasks.due_date is
  'Optional deadline as a calendar date in the user''s local calendar (no time component, so no timezone drift).';
comment on column public.tasks.extraction_id is
  'The AI extraction that produced this task, if any (traceability).';

-- Main list query: one user's tasks, filtered by status, ordered by deadline.
create index tasks_user_status_due_idx on public.tasks (user_id, status, due_date);
-- Foreign key index (Postgres does not index FKs automatically).
create index tasks_extraction_id_idx on public.tasks (extraction_id) where extraction_id is not null;


-- -----------------------------------------------------------------------------
-- tasks trigger: normalisation and server-managed columns
-- -----------------------------------------------------------------------------
create function public.tasks_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Immutable after creation. Column privileges already prevent clients from
    -- changing these; this is a second line of defence. (extraction_id is
    -- deliberately not pinned: its FK uses ON DELETE SET NULL.)
    new.id         := old.id;
    new.user_id    := old.user_id;
    new.source     := old.source;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;

  new.title       := btrim(new.title);
  new.description := nullif(btrim(new.description), '');

  -- completed_at tracks the moment a task most recently became done.
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status is distinct from 'done' then
      new.completed_at := now();
    else
      new.completed_at := old.completed_at;
    end if;
  else
    new.completed_at := null;
  end if;

  return new;
end;
$$;

create trigger tasks_before_write
  before insert or update on public.tasks
  for each row execute function public.tasks_before_write();


-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
-- `(select auth.uid())` is evaluated once per statement instead of once per
-- row (Supabase's recommended RLS performance pattern).

alter table public.tasks enable row level security;
alter table public.ai_extractions enable row level security;

create policy tasks_select_own on public.tasks
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy tasks_insert_own on public.tasks
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    -- An AI-sourced task may only reference one of the caller's own extractions.
    and (
      extraction_id is null
      or exists (
        select 1 from public.ai_extractions e
        where e.id = extraction_id and e.user_id = (select auth.uid())
      )
    )
  );

create policy tasks_update_own on public.tasks
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy tasks_delete_own on public.tasks
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Read-only for users. Writes go through the SECURITY DEFINER functions below.
create policy ai_extractions_select_own on public.ai_extractions
  for select to authenticated
  using ((select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- Privileges (least privilege, column level where it matters)
-- -----------------------------------------------------------------------------
revoke all on public.tasks from anon, authenticated;
grant select, delete on public.tasks to authenticated;
grant insert (title, description, status, priority, due_date, source, extraction_id)
  on public.tasks to authenticated;
grant update (title, description, status, priority, due_date)
  on public.tasks to authenticated;

revoke all on public.ai_extractions from anon, authenticated;
grant select on public.ai_extractions to authenticated;

revoke all on function public.tasks_before_write() from public, anon, authenticated;


-- -----------------------------------------------------------------------------
-- AI extraction bookkeeping and rate limiting
-- -----------------------------------------------------------------------------
-- Called by the extract-tasks Edge Function with the user's JWT, before the
-- LLM is called. It atomically enforces a rolling one-hour quota and records a
-- pending extraction.
--
-- Raises SQLSTATE 'PT429' (PostgREST maps the PTxxx class to that HTTP status)
-- with the number of seconds until the next slot frees up in HINT.
create function public.start_ai_extraction(p_input_chars integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_hourly_limit constant integer := 20;
  v_user_id      uuid := auth.uid();
  v_recent       integer;
  v_oldest       timestamptz;
  v_id           uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  if p_input_chars is null or p_input_chars < 1 or p_input_chars > 20000 then
    raise exception 'input_chars out of range' using errcode = '22023';
  end if;

  -- Serialise concurrent calls from the same user so the quota check cannot race.
  perform pg_advisory_xact_lock(hashtextextended('ai_extraction:' || v_user_id::text, 0));

  select count(*), min(created_at)
    into v_recent, v_oldest
    from public.ai_extractions
   where user_id = v_user_id
     and created_at > now() - interval '1 hour';

  if v_recent >= c_hourly_limit then
    raise exception 'AI extraction rate limit exceeded'
      using errcode = 'PT429',
            hint = greatest(1, ceil(extract(epoch from (v_oldest + interval '1 hour' - now()))))::text;
  end if;

  insert into public.ai_extractions (user_id, input_chars)
  values (v_user_id, p_input_chars)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.start_ai_extraction(integer) is
  'Enforces the per-user AI extraction quota (20 per rolling hour) and records a pending extraction. Returns its id.';

-- Records the outcome of a pending extraction. A user can only complete their
-- own pending rows, and only once.
create function public.finish_ai_extraction(
  p_extraction_id uuid,
  p_succeeded     boolean,
  p_model         text default null,
  p_task_count    integer default null,
  p_latency_ms    integer default null,
  p_input_tokens  integer default null,
  p_output_tokens integer default null,
  p_error_code    text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  update public.ai_extractions
     set status        = case when p_succeeded then 'succeeded' else 'failed' end::public.ai_extraction_status,
         model         = left(p_model, 100),
         task_count    = p_task_count,
         latency_ms    = p_latency_ms,
         input_tokens  = p_input_tokens,
         output_tokens = p_output_tokens,
         error_code    = left(p_error_code, 64),
         completed_at  = now()
   where id = p_extraction_id
     and user_id = auth.uid()
     and status = 'pending';
end;
$$;

comment on function public.finish_ai_extraction(uuid, boolean, text, integer, integer, integer, integer, text) is
  'Marks one of the caller''s pending AI extractions as succeeded or failed, with usage metadata.';

revoke all on function public.start_ai_extraction(integer) from public, anon;
revoke all on function public.finish_ai_extraction(uuid, boolean, text, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.start_ai_extraction(integer) to authenticated;
grant execute on function public.finish_ai_extraction(uuid, boolean, text, integer, integer, integer, integer, text) to authenticated;
