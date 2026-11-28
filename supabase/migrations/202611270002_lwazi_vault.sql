insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lwazi-vault',
  'lwazi-vault',
  false,
  10485760,
  array['application/pdf','image/jpeg','image/png']
)
on conflict (id) do update set
  public = excluded.public,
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
