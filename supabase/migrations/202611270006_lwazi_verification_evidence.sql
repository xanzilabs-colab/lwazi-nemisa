alter table public.verification_history
  add column if not exists submission_type text not null default 'text'
    check (submission_type in ('text', 'url', 'image')),
  add column if not exists evidence jsonb not null default '[]'::jsonb,
  add column if not exists source_urls jsonb not null default '[]'::jsonb,
  add column if not exists checks_not_completed jsonb not null default '[]'::jsonb,
  add column if not exists generated_opportunity_id text;
