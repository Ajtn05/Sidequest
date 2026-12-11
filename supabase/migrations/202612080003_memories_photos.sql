begin;

alter table public.places
  add column if not exists occurred_on date,
  add column if not exists location_name text not null default '',
  add column if not exists photos text[] not null default '{}',
  add column if not exists quest_id uuid references public.quests(id) on delete set null;
alter table public.places drop constraint if exists places_check1;
alter table public.places drop constraint if exists places_location_required;
alter table public.places add constraint places_location_required
  check (latitude is not null or kind in ('date','plan','memory'));
alter table public.places drop constraint if exists places_kind_check;
alter table public.places add constraint places_kind_check check (kind in ('favorite','date','plan','memory'));
alter table public.places drop constraint if exists places_plan_date;
alter table public.places add constraint places_plan_date check (kind<>'plan' or occurred_on is not null);
create unique index if not exists places_quest_record_idx on public.places(quest_id) where quest_id is not null;

create or replace function public.valid_place_photos(paths text[], world_id uuid)
returns boolean language sql immutable set search_path=public as $$
  select cardinality(paths)<=6 and array_position(paths,null) is null
    and not exists (
      select 1 from unnest(paths) path where path !~
      ('^' || world_id::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$')
    );
$$;
alter table public.places drop constraint if exists places_photos_valid;
alter table public.places add constraint places_photos_valid check (public.valid_place_photos(photos,couple_id));
alter table public.places drop constraint if exists places_location_name_length;
alter table public.places add constraint places_location_name_length check (char_length(location_name)<=200);
alter table public.places drop constraint if exists places_quest_kind;
alter table public.places add constraint places_quest_kind check (quest_id is null or kind='memory');

-- Linked quest records must belong to the same world and describe a completed quest.
create or replace function public.check_place_quest() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.quest_id is not null and not exists (
    select 1 from public.quests where id=new.quest_id and couple_id=new.couple_id and status='completed'
  ) then raise exception 'Choose a completed quest in your world.'; end if;
  return new;
end;$$;
drop trigger if exists check_place_quest on public.places;
create trigger check_place_quest before insert or update on public.places
for each row execute function public.check_place_quest();

grant insert (occurred_on,location_name,photos,quest_id),
      update (occurred_on,location_name,photos) on public.places to authenticated;
grant execute on function public.valid_place_photos(text[],uuid) to authenticated;

-- Status and date record commit together. A repeated request cannot duplicate the record.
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
  insert into public.places(id,couple_id,kind,title,note,latitude,longitude,occurred_on,location_name,photos,quest_id)
    values(memory_id,q.couple_id,'memory',q.title,record_note,q.latitude,q.longitude,record_date,q.location_name,record_photos,q.id);
  return memory_id;
end;$$;
revoke all on function public.complete_quest_with_memory(uuid,uuid,date,text,text[]) from public,anon;
grant execute on function public.complete_quest_with_memory(uuid,uuid,date,text,text[]) to authenticated;
commit;
