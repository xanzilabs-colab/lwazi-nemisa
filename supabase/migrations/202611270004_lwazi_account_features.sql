create table if not exists public.verification_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  submitted_text text not null,
  verdict text not null,
  reason text not null,
  source_url text,
  extracted jsonb not null default '{}'::jsonb,
  comparison jsonb,
  generated_listing jsonb,
  checked_at timestamptz not null default now()
);

alter table public.verification_history enable row level security;
drop policy if exists "Verification history is private" on public.verification_history;
create policy "Verification history is private" on public.verification_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.application_jobs (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete cascade,
  organization text,
  opportunity_title text,
  official_url text not null,
  recipe_id text,
  status text not null default 'queued',
  current_step text not null default 'Starting',
  message text not null default '',
  log jsonb not null default '[]'::jsonb,
  needs_user boolean not null default false,
  ready_for_review boolean not null default false,
  cancelled boolean not null default false,
  submitted boolean not null default false,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.application_jobs enable row level security;
drop policy if exists "Application jobs are private" on public.application_jobs;
create policy "Application jobs are private" on public.application_jobs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.application_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  document_key text not null,
  storage_path text not null,
  file_name text not null,
  file_size integer not null,
  mime_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, document_key)
);

alter table public.application_documents enable row level security;
drop policy if exists "Application documents are private" on public.application_documents;
create policy "Application documents are private" on public.application_documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
