begin;

alter table public.places drop constraint if exists places_plan_date;

grant delete on public.quests to authenticated;
drop policy if exists requester_deletes_quests on public.quests;
create policy requester_deletes_quests on public.quests for delete to authenticated
  using (couple_id=public.my_couple_id() and created_by=auth.uid());

commit;
