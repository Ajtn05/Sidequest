-- Bootstrap once in a fresh Supabase project's SQL editor.
-- Then apply supabase/migrations/*.sql in filename order for the current behavior.
-- All location and mission writes are checked in Postgres, not trusted to the UI.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.couples (
  id uuid primary key default gen_random_uuid(),
  invite_hash text,
  invite_expires_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 32),
  role text not null default 'dispatcher' check (role in ('dispatcher','player')),
  couple_id uuid references public.couples(id),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  sharing_location boolean not null default false,
  location_updated_at timestamptz,
  constraint location_consistent check (
    (sharing_location and latitude is not null and longitude is not null and location_updated_at is not null)
    or (not sharing_location and latitude is null and longitude is null and location_updated_at is null)
  )
);
create unique index one_of_each_player_per_world on public.profiles(couple_id,role) where couple_id is not null;
create table public.quests (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null check (char_length(btrim(description)) between 1 and 500),
  category text not null check (category in ('coffee','food','date','surprise','errand')),
  reward integer not null check (reward in (25,50,75,100,150,200,250)),
  status text not null default 'available' check (status in ('available','in_progress','completed')),
  location_name text not null default '' check (char_length(location_name)<=100),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((latitude is null) = (longitude is null)),
  check ((status = 'completed') = (completed_at is not null))
);
create index quests_world_idx on public.quests(couple_id,created_at desc);

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id,name) values (new.id,coalesce(nullif(left(btrim(new.raw_user_meta_data->>'name'),32),''),'Player'));
  return new;
end;$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.my_couple_id() returns uuid language sql stable security definer set search_path=public as $$
  select couple_id from public.profiles where id=auth.uid();
$$;
create function public.my_role() returns text language sql stable security definer set search_path=public as $$
  select role from public.profiles where id=auth.uid();
$$;

alter table public.couples enable row level security;
alter table public.profiles enable row level security;
alter table public.quests enable row level security;
create policy own_world on public.couples for select to authenticated using (id=public.my_couple_id());
create policy paired_profiles on public.profiles for select to authenticated using (id=auth.uid() or couple_id=public.my_couple_id());
create policy paired_quests on public.quests for select to authenticated using (couple_id=public.my_couple_id());
create policy maker_creates_quests on public.quests for insert to authenticated with check (
  couple_id=public.my_couple_id() and created_by=auth.uid() and public.my_role()='dispatcher'
  and status='available' and completed_at is null
);

-- No direct profile or mission updates. The functions below enforce role and transitions.
revoke all on public.profiles,public.couples,public.quests from anon,authenticated;
grant select on public.profiles,public.couples,public.quests to authenticated;
grant insert (couple_id,created_by,title,description,category,reward,location_name,latitude,longitude) on public.quests to authenticated;

create function public.create_world() returns text language plpgsql security definer set search_path=public,extensions as $$
declare me public.profiles; world_id uuid; code text;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select * into me from public.profiles where id=auth.uid() for update;
  if not found then raise exception 'Your player profile was not found.'; end if;
  if me.couple_id is not null then
    if me.role<>'dispatcher' then raise exception 'You already belong to a world.'; end if;
    perform 1 from public.couples where id=me.couple_id for update;
    if exists(select 1 from public.profiles where couple_id=me.couple_id and id<>me.id) then raise exception 'Your world already has two players.'; end if;
    world_id:=me.couple_id;
  else
    insert into public.couples default values returning id into world_id;
    update public.profiles set couple_id=world_id,role='dispatcher' where id=me.id;
  end if;
  code:=upper(encode(gen_random_bytes(6),'hex'));
  update public.couples set invite_hash=encode(digest(code,'sha256'),'hex'),invite_expires_at=now()+interval '24 hours' where id=world_id;
  return code;
end;$$;

create function public.join_world(invite_code text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare me public.profiles; world_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if invite_code !~* '^[0-9a-f]{12}$' then raise exception 'Enter a valid 12-character invite code.'; end if;
  select * into me from public.profiles where id=auth.uid() for update;
  if not found then raise exception 'Your player profile was not found.'; end if;
  if me.couple_id is not null then raise exception 'You already belong to a world.'; end if;
  select id into world_id from public.couples where invite_hash=encode(digest(upper(invite_code),'sha256'),'hex') and invite_expires_at>now() for update;
  if world_id is null then raise exception 'This invite code is invalid or expired. Ask your partner for a new one.'; end if;
  if (select count(*) from public.profiles where couple_id=world_id)<>1 then raise exception 'This world already has two players.'; end if;
  update public.profiles set couple_id=world_id,role='player' where id=me.id;
  update public.couples set invite_hash=null,invite_expires_at=null where id=world_id;
end;$$;

create function public.set_quest_status(quest_id uuid,new_status text) returns void language plpgsql security definer set search_path=public as $$
declare q public.quests;
begin
  if auth.uid() is null or public.my_role()<>'player' then raise exception 'Only player two can accept or complete missions.'; end if;
  select * into q from public.quests where id=quest_id and couple_id=public.my_couple_id() for update;
  if not found then raise exception 'This quest was not found in your world.'; end if;
  if not ((q.status='available' and new_status='in_progress') or (q.status='in_progress' and new_status='completed')) then raise exception 'That mission transition is not available.'; end if;
  update public.quests set status=new_status,completed_at=case when new_status='completed' then now() else null end where id=q.id;
end;$$;

create function public.share_location(lat double precision,lng double precision) returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if public.my_couple_id() is null then raise exception 'Pair with your partner before sharing your location.'; end if;
  if (lat is null)<>(lng is null) then raise exception 'Both coordinates are required.'; end if;
  if lat is not null and (lat < -90 or lat > 90 or lng < -180 or lng > 180) then raise exception 'Invalid coordinates.'; end if;
  update public.profiles set latitude=lat,longitude=lng,sharing_location=(lat is not null),location_updated_at=case when lat is null then null else now() end where id=auth.uid();
end;$$;

revoke all on function public.handle_new_user() from public,anon,authenticated;
revoke all on function public.my_couple_id(),public.my_role(),public.create_world(),public.join_world(text),public.set_quest_status(uuid,text),public.share_location(double precision,double precision) from public,anon;
grant execute on function public.my_couple_id(),public.my_role(),public.create_world(),public.join_world(text),public.set_quest_status(uuid,text),public.share_location(double precision,double precision) to authenticated;

-- Realtime subscribers still go through the SELECT policies above.
do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.profiles,public.quests;
  end if;
end $$;
commit;
