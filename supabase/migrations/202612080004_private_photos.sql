begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('couple-photos','couple-photos',false,5242880,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists couple_photos_read on storage.objects;
create policy couple_photos_read on storage.objects for select to authenticated using (
  bucket_id='couple-photos' and (storage.foldername(name))[1]=public.my_couple_id()::text
);
drop policy if exists couple_photos_upload on storage.objects;
create policy couple_photos_upload on storage.objects for insert to authenticated with check (
  bucket_id='couple-photos' and (storage.foldername(name))[1]=public.my_couple_id()::text
  and (storage.foldername(name))[2]=auth.uid()::text
  and public.valid_place_photos(array[name],public.my_couple_id())
);
-- Unlinked photos can be removed after an edit, failed save, or deleted record.
drop policy if exists couple_photos_remove on storage.objects;
create policy couple_photos_remove on storage.objects for delete to authenticated using (
  bucket_id='couple-photos' and (storage.foldername(name))[1]=public.my_couple_id()::text
  and not exists(select 1 from public.places p where p.couple_id=public.my_couple_id() and name=any(p.photos))
);
commit;
