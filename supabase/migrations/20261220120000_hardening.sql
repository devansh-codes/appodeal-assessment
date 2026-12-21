-- Hardening from the pre-submission review.
--
-- 1. A title must contain a visible character. btrim() only strips spaces, so a
--    title of "\n" or "\t" passed the original check (the app blocks it, but the
--    database is the last line of defence for any client).
-- 2. AI extractions left pending (the function was killed between reserving and
--    finishing) are closed as failed on the user's next request, so the audit log
--    never holds rows that look in-flight forever. They still count toward the
--    hourly quota, which is the safe default.

alter table public.tasks drop constraint tasks_title_check;
alter table public.tasks
  add constraint tasks_title_check
  check (char_length(title) between 1 and 200 and title ~ '[^[:space:]]');

create or replace function public.start_ai_extraction(p_input_chars integer)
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

  -- The Edge Function gives up after 50 s, so anything pending for 5 minutes was abandoned.
  update public.ai_extractions
     set status = 'failed', error_code = 'ABANDONED', completed_at = now()
   where user_id = v_user_id
     and status = 'pending'
     and created_at < now() - interval '5 minutes';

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
