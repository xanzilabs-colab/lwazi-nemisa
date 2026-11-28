alter table public.application_documents
  add column if not exists verification_status text not null default 'not_checked';

alter table public.application_documents enable row level security;
drop policy if exists "Application documents are private" on public.application_documents;
create policy "Application documents are private" on public.application_documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table public.application_documents
  drop constraint if exists application_documents_owner_storage_path_check;
alter table public.application_documents
  add constraint application_documents_owner_storage_path_check
  check (storage_path like (user_id::text || '/%'));

alter table public.application_documents
  drop constraint if exists application_documents_category_check;
alter table public.application_documents
  add constraint application_documents_category_check
  check (document_key in (
    'id', 'passport', 'matric_certificate', 'results', 'transcript', 'school_report',
    'income', 'address', 'cv', 'acceptance', 'certificate', 'parent1_id', 'parent2_id', 'other'
  ));

create index if not exists application_documents_user_key_idx
  on public.application_documents (user_id, document_key);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lwazi-vault',
  'lwazi-vault',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Vault owners can read" on storage.objects;
create policy "Vault owners can read" on storage.objects for select
using (bucket_id = 'lwazi-vault' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Vault owners can upload" on storage.objects;
create policy "Vault owners can upload" on storage.objects for insert
with check (bucket_id = 'lwazi-vault' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Vault owners can replace" on storage.objects;
create policy "Vault owners can replace" on storage.objects for update
using (bucket_id = 'lwazi-vault' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'lwazi-vault' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Vault owners can delete" on storage.objects;
create policy "Vault owners can delete" on storage.objects for delete
using (bucket_id = 'lwazi-vault' and (storage.foldername(name))[1] = auth.uid()::text);
