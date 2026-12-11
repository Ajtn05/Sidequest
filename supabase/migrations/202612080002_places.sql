begin;

create table public.places (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples on delete cascade,
  kind text not null check (kind in ('favorite','date','memory')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 500),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  created_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null)),
  check (latitude is not null or kind='date')
);
create index places_world_idx on public.places(couple_id, created_at desc);

alter table public.places enable row level security;
create policy shared_places on public.places for all to authenticated
  using (couple_id=public.my_couple_id()) with check (couple_id=public.my_couple_id());

revoke all on public.places from public, anon, authenticated;
grant select, delete on public.places to authenticated;
grant insert (couple_id,kind,title,note,latitude,longitude),
      update (kind,title,note,latitude,longitude) on public.places to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.places;
  end if;
end $$;
commit;
