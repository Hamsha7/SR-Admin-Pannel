-- Row Level Security.
-- The mobile app never talks to the database or to Supabase's auto-generated REST API: it only calls our /v1 API,
-- and the admin panel reaches Postgres only through the server-side repository layer, which checks admin roles itself.
-- So every table has RLS turned ON with NO policies for the `anon` / `authenticated` roles: Supabase's public
-- PostgREST endpoint can read or write nothing, even with the anon key. Our server connects as the table owner,
-- which RLS does not restrict. On AWS RDS these statements are harmless and authorization stays in the API layer.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    revoke execute on all functions in schema public from anon, authenticated;
  end if;
end $$;
