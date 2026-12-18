-- =============================================================================
-- Timelost Cards - Supabase schema
--
-- Run the WHOLE file in: Supabase dashboard -> SQL Editor -> New query -> Run.
-- It is safe to run more than once.
--
-- Products stay in Shopify. This database only holds:
--   profiles           one row per user, with the role ('customer' or 'admin')
--   batch_runs         one row per Batch Admin run (who, what, when, result)
--   batch_log_entries  one row per product/variant a run touched (old -> new)
--
-- Access model
--   * The Next.js server writes logs with the SECRET key (it bypasses RLS).
--   * Signed-in users can only READ. Only admins can read the logs.
--   * Nobody can change a role (or a log) from the browser.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- profiles: one row per auth user, created automatically on sign-up
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  role       text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users that signed up before this script was run
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- True when the signed-in user is an admin. SECURITY DEFINER so the policies
-- below can ask "is this an admin?" without recursing into profiles' own RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;


-- -----------------------------------------------------------------------------
-- batch_runs: one row per Batch Admin run
-- -----------------------------------------------------------------------------
create table if not exists public.batch_runs (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  finished_at    timestamptz,
  actor_id       uuid references auth.users (id) on delete set null,
  actor_email    text,                       -- copied, so the log survives user deletion
  operation      text not null check (operation in ('price', 'inventory', 'category', 'product_update', 'product_create', 'product_delete')),
  params         jsonb not null default '{}'::jsonb,   -- what the admin chose, e.g. {"mode":"percent","value":-10}
  status         text not null default 'running'
                   check (status in ('running', 'completed', 'partial', 'failed')),
  total_items    integer not null default 0,
  ok_count       integer not null default 0,
  failed_count   integer not null default 0,
  skipped_count  integer not null default 0,
  note           text
);

create index if not exists batch_runs_created_at_idx on public.batch_runs (created_at desc);

-- Added later: product edits, creates and deletes are logged too. On an
-- existing database the table already exists, so its check is replaced here
-- (safe to run more than once).
alter table public.batch_runs drop constraint if exists batch_runs_operation_check;
alter table public.batch_runs add constraint batch_runs_operation_check
  check (operation in ('price', 'inventory', 'category', 'product_update', 'product_create', 'product_delete'));


-- -----------------------------------------------------------------------------
-- batch_log_entries: everything a run did, item by item
-- -----------------------------------------------------------------------------
create table if not exists public.batch_log_entries (
  id             uuid primary key default gen_random_uuid(),
  run_id         uuid not null references public.batch_runs (id) on delete cascade,
  seq            integer not null,           -- order inside the run
  created_at     timestamptz not null default now(),
  product_id     text not null,              -- Shopify GID
  product_title  text,
  variant_id     text,
  variant_title  text,
  field          text not null,              -- 'price', 'inventory', 'tags', 'productType', ...
  old_value      text,
  new_value      text,
  status         text not null check (status in ('ok', 'failed', 'skipped')),
  error          text
);

create index if not exists batch_log_entries_run_idx on public.batch_log_entries (run_id, seq);
create index if not exists batch_log_entries_created_at_idx on public.batch_log_entries (created_at desc);


-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.batch_runs        enable row level security;
alter table public.batch_log_entries enable row level security;

drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());

drop policy if exists "batch_runs: admins read" on public.batch_runs;
create policy "batch_runs: admins read"
  on public.batch_runs for select to authenticated
  using (public.is_admin());

drop policy if exists "batch_log_entries: admins read" on public.batch_log_entries;
create policy "batch_log_entries: admins read"
  on public.batch_log_entries for select to authenticated
  using (public.is_admin());

-- There is intentionally NO insert/update/delete policy for browser users.
-- Only the server (secret key = service_role, which bypasses RLS) can write.


-- -----------------------------------------------------------------------------
-- Table privileges (explicit, so it works whether or not the project
-- automatically exposes new tables to the Data API)
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

revoke all on public.profiles, public.batch_runs, public.batch_log_entries from anon, authenticated;
grant select on public.profiles, public.batch_runs, public.batch_log_entries to authenticated;
grant all    on public.profiles, public.batch_runs, public.batch_log_entries to service_role;

grant execute on function public.is_admin() to authenticated;


-- -----------------------------------------------------------------------------
-- AFTER you have created your own user (sign up in the app, or Supabase
-- dashboard -> Authentication -> Users -> Add user), make yourself admin.
-- Replace the e-mail, remove the two dashes at the start of the line, run it:
--
-- update public.profiles set role = 'admin' where email = 'you@example.com';
-- -----------------------------------------------------------------------------
