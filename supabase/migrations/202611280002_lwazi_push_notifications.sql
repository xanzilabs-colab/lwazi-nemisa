create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null check (jsonb_typeof(subscription) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

alter table public.push_subscriptions enable row level security;
drop policy if exists "Users manage their own push subscriptions" on public.push_subscriptions;
create policy "Users manage their own push subscriptions" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.application_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_job_id uuid references public.application_jobs(id) on delete cascade,
  notification_key text not null,
  kind text not null check (kind in ('needs_you', 'ready')),
  title text not null,
  body text not null,
  href text not null default '/prepare/',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, notification_key)
);

create index if not exists application_notifications_unread_idx
  on public.application_notifications (user_id, created_at desc) where read_at is null;

alter table public.application_notifications enable row level security;
drop policy if exists "Users manage their own application notifications" on public.application_notifications;
create policy "Users manage their own application notifications" on public.application_notifications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
