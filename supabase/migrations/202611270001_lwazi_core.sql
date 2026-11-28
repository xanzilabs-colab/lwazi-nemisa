create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  marks jsonb not null default '{}'::jsonb,
  province text,
  household_income numeric,
  documents_ready text[] not null default '{}',
  goals jsonb not null default '{"goals":[],"where":"za","countries":[]}'::jsonb,
  application_profile jsonb not null default '{}'::jsonb,
  progress jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.check_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  verdict text not null,
  scrubbed_snippet text not null,
  title text not null,
  opportunity_type text,
  level text,
  reason text,
  source_url text,
  checked_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create table if not exists public.checklists (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  kind text not null,
  organization text not null,
  deadline text,
  items jsonb not null default '[]'::jsonb,
  verdict text,
  official_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reminders (
  user_id uuid not null references auth.users(id) on delete cascade,
  checklist_id text not null references checklists(id) on delete cascade,
  remind_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, checklist_id)
);

alter table public.profiles add column if not exists goals jsonb not null default '{"goals":[],"where":"za","countries":[]}'::jsonb;
alter table public.profiles add column if not exists application_profile jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists progress jsonb not null default '{}'::jsonb;

alter table public.profiles enable row level security;
alter table public.check_history enable row level security;
alter table public.checklists enable row level security;
alter table public.reminders enable row level security;

drop policy if exists "Profiles are private" on public.profiles;
create policy "Profiles are private" on public.profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Checks are private" on public.check_history;
create policy "Checks are private" on public.check_history for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Checklists are private" on public.checklists;
create policy "Checklists are private" on public.checklists for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Reminders are private" on public.reminders;
create policy "Reminders are private" on public.reminders for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
