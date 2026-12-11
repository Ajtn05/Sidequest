begin;

alter table public.quests drop constraint if exists quests_created_by_fkey;
alter table public.quests add constraint quests_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete cascade;

create or replace function public.is_google_maps_url(value text)
returns boolean language sql immutable set search_path = public as $$
  select value is not null
    and char_length(value) <= 2048
    and value !~ '[[:space:][:cntrl:]]'
    and value ~ '^https://((maps[.]app[.]goo[.]gl/|goo[.]gl/maps/)[a-zA-Z0-9_-]+/?([?#]|$)|((www[.]|maps[.])?google[.](com|co[.][a-z]{2}|com[.][a-z]{2}|[a-z]{2}))/maps([/?#]|$)|maps[.]google[.](com|co[.][a-z]{2}|com[.][a-z]{2}|[a-z]{2})/\?[^#])';
$$;

create or replace function public.cleanup_orphaned_photos(
  older_than interval default interval '24 hours'
) returns integer language plpgsql security definer set search_path = public, storage as $$
declare
  deleted_count integer;
begin
  delete from storage.objects o
  where o.bucket_id = 'couple-photos'
    and o.created_at < now() - older_than
    and not exists (
      select 1 from public.places p where o.name = any(p.photos)
    );
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.cleanup_orphaned_photos(interval) from public, anon, authenticated;

commit;
