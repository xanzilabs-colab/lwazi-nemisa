-- VULA stores only optional account profile data, checklist progress, and
-- scrubbed check history. Poster screenshots, raw poster text, phone numbers,
-- and identity documents must never be written to this database or Storage.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  marks jsonb not null default '{}'::jsonb,
  province text,
  household_income numeric(12, 2),
  documents_ready text[] not null default '{}',
  under18 boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_marks_object check (jsonb_typeof(marks) = 'object'),
  constraint profiles_income_nonnegative check (household_income is null or household_income >= 0),
  constraint profiles_province_length check (province is null or char_length(province) <= 100)
);

create table if not exists public.check_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null default gen_random_uuid(),
  verdict text not null check (verdict in ('verified', 'needs_verification', 'suspicious', 'confirmed_scam')),
  scrubbed_snippet text not null default '',
  title text not null default '' check (char_length(title) <= 200),
  opportunity_type text check (opportunity_type is null or opportunity_type in ('job', 'learnership', 'bursary', 'internship', 'study', 'other')),
  created_at timestamptz not null default now(),
  constraint check_history_snippet_length check (char_length(scrubbed_snippet) <= 500),
  constraint check_history_snippet_scrubbed check (
    scrubbed_snippet !~* '\m(?:\+?27|0)[0-9 -]{8,}\M'
    and scrubbed_snippet !~ '\m[0-9]{9,13}\M'
    and scrubbed_snippet !~* '\m[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\M'
  ),
  constraint check_history_title_scrubbed check (
    title !~* '\m(?:\+?27|0)[0-9 -]{8,}\M'
    and title !~ '\m[0-9]{9,13}\M'
    and title !~* '\m[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\M'
  ),
  constraint check_history_client_unique unique (user_id, client_id)
);

create table if not exists public.checklists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  check_id uuid references public.check_history (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  kind text not null check (kind in ('bursary', 'learnership', 'internship', 'job', 'study', 'business')),
  organization text not null default '',
  items jsonb not null default '[]'::jsonb,
  deadline date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint checklists_items_array check (jsonb_typeof(items) = 'array')
);

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  checklist_id uuid not null references public.checklists (id) on delete cascade,
  remind_at timestamptz not null,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists check_history_user_created_idx on public.check_history (user_id, created_at desc);
create index if not exists checklists_user_updated_idx on public.checklists (user_id, updated_at desc);
create index if not exists reminders_user_due_idx on public.reminders (user_id, remind_at);
create unique index if not exists reminders_user_checklist_unique on public.reminders (user_id, checklist_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists checklists_set_updated_at on public.checklists;
create trigger checklists_set_updated_at
before update on public.checklists
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.check_history enable row level security;
alter table public.checklists enable row level security;
alter table public.reminders enable row level security;

revoke all on table public.profiles, public.check_history, public.checklists, public.reminders from public, anon, authenticated;
grant select, insert, update, delete on table public.profiles, public.check_history, public.checklists, public.reminders to authenticated;

drop policy if exists "Users manage their own profile" on public.profiles;
create policy "Users manage their own profile"
on public.profiles for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own check history" on public.check_history;
create policy "Users manage their own check history"
on public.check_history for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own checklists" on public.checklists;
create policy "Users manage their own checklists"
on public.checklists for all to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and (
    check_id is null
    or exists (
      select 1 from public.check_history h
      where h.id = checklists.check_id and h.user_id = (select auth.uid())
    )
  )
);

drop policy if exists "Users manage their own reminders" on public.reminders;
create policy "Users manage their own reminders"
on public.reminders for all to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.checklists c
    where c.id = reminders.checklist_id and c.user_id = (select auth.uid())
  )
);

-- Private, opt-in JSON export bucket. Paths must begin with the authenticated
-- user's UUID. App screenshots and identity documents are never uploaded.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-exports', 'user-exports', false, 1048576, array['application/json'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users read their own exports" on storage.objects;
create policy "Users read their own exports"
on storage.objects for select to authenticated
using (bucket_id = 'user-exports' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users upload their own exports" on storage.objects;
create policy "Users upload their own exports"
on storage.objects for insert to authenticated
with check (bucket_id = 'user-exports' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users update their own exports" on storage.objects;
create policy "Users update their own exports"
on storage.objects for update to authenticated
using (bucket_id = 'user-exports' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'user-exports' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users delete their own exports" on storage.objects;
create policy "Users delete their own exports"
on storage.objects for delete to authenticated
using (bucket_id = 'user-exports' and (storage.foldername(name))[1] = (select auth.uid())::text);
