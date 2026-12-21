-- Minimal stand-in for the parts of a Supabase Postgres instance the
-- migrations rely on, so they can run in an in-process Postgres (PGlite).
--   * the anon / authenticated / service_role API roles
--   * auth.users and auth.uid(), which reads the JWT `sub` claim exactly as
--     Supabase's implementation does (via request.jwt.claims)
--   * Supabase's permissive default privileges on the public schema, so the
--     tests prove the migration's explicit REVOKE/GRANTs are what lock it down
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
create table auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text unique
);

create function auth.uid() returns uuid
language sql stable
as $$
  select nullif(
    coalesce(
      current_setting('request.jwt.claim.sub', true),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    ),
    ''
  )::uuid
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
