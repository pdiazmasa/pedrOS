-- Fotos del cuerpo: una por día, en un bucket privado. Cada archivo va en la carpeta de su dueño.
alter table public.daily_log add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('body-photos', 'body-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false;

create policy body_photos_own on storage.objects for all to authenticated
  using (bucket_id = 'body-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'body-photos' and (storage.foldername(name))[1] = auth.uid()::text);
