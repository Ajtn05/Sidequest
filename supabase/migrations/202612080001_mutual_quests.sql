-- Each world contains at most two people. A quest's recipient is the member
-- other than created_by, so existing quests need no reassignment or backfill.
begin;
drop policy if exists maker_creates_quests on public.quests;
drop policy if exists partner_creates_quests on public.quests;
create policy partner_creates_quests on public.quests for insert to authenticated with check (
  couple_id=public.my_couple_id() and created_by=auth.uid()
  and status='available' and completed_at is null
  and exists (
    select 1 from public.profiles partner
    where partner.couple_id=quests.couple_id and partner.id<>auth.uid()
  )
);

create or replace function public.set_quest_status(quest_id uuid,new_status text) returns void
language plpgsql security definer set search_path=public as $$
declare q public.quests;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select * into q from public.quests where id=quest_id and couple_id=public.my_couple_id() for update;
  if not found then raise exception 'This quest was not found in your world.'; end if;
  if q.created_by=auth.uid() then raise exception 'Only the recipient can accept or complete this quest.'; end if;
  if not ((q.status='available' and new_status='in_progress') or (q.status='in_progress' and new_status='completed')) then raise exception 'That mission transition is not available.'; end if;
  update public.quests set status=new_status,completed_at=case when new_status='completed' then now() else null end where id=q.id;
end;$$;
revoke all on function public.set_quest_status(uuid,text) from public,anon;
grant execute on function public.set_quest_status(uuid,text) to authenticated;
commit;
