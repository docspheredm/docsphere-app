-- Private bucket for clinical photos. Object path convention:
--   <tenant_id>/<capture_id>.<ext>
-- The first path segment must be a tenant the user belongs to.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('captures', 'captures', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public = false;

create policy captures_read on storage.objects for select to authenticated
  using (bucket_id = 'captures' and app.is_member(app.try_uuid((storage.foldername(name))[1])));

create policy captures_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'captures' and app.is_member(app.try_uuid((storage.foldername(name))[1])));

-- No update/delete policy: photos are part of the clinical record.
