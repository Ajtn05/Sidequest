begin;

create or replace function public.is_google_maps_url(value text)
returns boolean language sql immutable set search_path=public as $$
  select char_length(value)<=2048 and value !~ '[[:space:][:cntrl:]]'
    and value ~ '^https://((maps[.]app[.]goo[.]gl/|goo[.]gl/maps/)[a-zA-Z0-9_-]+/?([?#]|$)|((www[.]|maps[.])?google[.]com|(www[.]|maps[.])google[.]com[.]ph)/maps([/?#]|$))';
$$;

alter table public.places add column if not exists maps_url text;
alter table public.quests add column if not exists maps_url text;
alter table public.places drop constraint if exists places_maps_url_check;
alter table public.places add constraint places_maps_url_check check (maps_url is null or public.is_google_maps_url(maps_url));
alter table public.quests drop constraint if exists quests_maps_url_check;
alter table public.quests add constraint quests_maps_url_check check (maps_url is null or public.is_google_maps_url(maps_url));

alter table public.places drop constraint if exists places_location_required;
alter table public.places add constraint places_location_required
  check (latitude is not null or maps_url is not null or kind in ('date','plan','memory'));

grant insert (maps_url), update (maps_url) on public.places to authenticated;
grant insert (maps_url) on public.quests to authenticated;

create or replace function public.complete_quest_with_memory(
  quest_id uuid, memory_id uuid, record_date date, record_note text, record_photos text[]
) returns uuid language plpgsql security definer set search_path=public as $$
declare q public.quests; existing_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select * into q from public.quests where id=quest_id and couple_id=public.my_couple_id() for update;
  if not found then raise exception 'This quest was not found in your world.'; end if;
  if q.created_by=auth.uid() then raise exception 'Only the recipient can complete this quest.'; end if;
  select id into existing_id from public.places p where p.quest_id=q.id;
  if q.status='completed' and existing_id is not null then return existing_id; end if;
  if q.status not in ('in_progress','completed') then raise exception 'Accept the mission first.'; end if;
  if record_date is null then raise exception 'Choose the date for this memory.'; end if;
  if q.status='in_progress' then
    perform public.set_quest_status(q.id,'completed');
  end if;
  insert into public.places(id,couple_id,kind,title,note,latitude,longitude,occurred_on,location_name,photos,quest_id,maps_url)
    values(memory_id,q.couple_id,'memory',q.title,record_note,q.latitude,q.longitude,record_date,q.location_name,record_photos,q.id,q.maps_url);
  return memory_id;
end;$$;
commit;
