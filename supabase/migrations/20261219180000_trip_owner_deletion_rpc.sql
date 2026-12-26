begin;

-- Prepared for owner approval. Do not execute remotely without explicit approval.
-- Deletes the complete dependent trip graph while preserving Google Drive files.
-- drive_media metadata is removed; the actual Drive objects are deleted only by
-- the explicitly confirmed frontend Drive-delete flow before this RPC is called.
create or replace function public.guard_owner_membership()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public
as $$
begin
  if (tg_op='DELETE' and old.role='owner' and current_setting('aevyra.owner_deletion', true) is distinct from 'on')
     or (tg_op='UPDATE' and old.role='owner') then
    raise exception 'canonical owner membership cannot be changed';
  end if;
  if tg_op<>'DELETE' and new.role='owner' and (current_setting('aevyra.owner_bootstrap',true) is distinct from 'on' or new.user_id is distinct from (select owner_id from public.trips where id=new.trip_id)) then
    raise exception 'only the trip owner may be the canonical owner';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

create or replace function public.delete_trip_by_local_id(target_local_id text)
returns void
language plpgsql
security definer
set search_path=pg_catalog,public
as $$
declare target_trip uuid;
begin
  perform set_config('aevyra.owner_deletion','on',true);
  select id into target_trip
  from public.trips
  where owner_id=auth.uid() and local_id=target_local_id
  for update;
  if target_trip is null then raise exception 'trip owner authorization required'; end if;
  if exists(select 1 from public.journey_sessions where trip_id=target_trip and state in('active','paused')) then
    raise exception 'active journey must be completed or cancelled before deletion';
  end if;
  delete from public.trip_poll_votes where trip_id=target_trip;
  delete from public.expense_splits where trip_id=target_trip;
  delete from public.trip_poll_options where trip_id=target_trip;
  delete from public.trip_polls where trip_id=target_trip;
  delete from public.trip_suggestions where trip_id=target_trip;
  delete from public.trip_history where trip_id=target_trip;
  delete from public.trip_settlements where trip_id=target_trip;
  delete from public.expenses where trip_id=target_trip;
  delete from public.journey_sessions where trip_id=target_trip;
  delete from public.memories where trip_id=target_trip;
  delete from public.trip_activities where trip_id=target_trip;
  delete from public.trip_days where trip_id=target_trip;
  delete from public.trip_members where trip_id=target_trip;
  delete from public.trip_invitations where trip_id=target_trip;
  delete from public.trip_budgets where trip_id=target_trip;
  delete from public.trip_public_shares where trip_id=target_trip;
  delete from public.drive_trip_folders where user_id=auth.uid() and trip_local_id=target_local_id;
  delete from public.drive_media where user_id=auth.uid() and trip_local_id=target_local_id;
  delete from public.trips where id=target_trip and owner_id=auth.uid();
  if not found then raise exception 'trip deletion was not confirmed'; end if;
end $$;

create or replace function public.leave_trip_by_local_id(target_local_id text)
returns void
language plpgsql
security definer
set search_path=pg_catalog,public
as $$
declare target_trip uuid;
begin
  select t.id into target_trip
  from public.trips t join public.trip_members m on m.trip_id=t.id
  where t.local_id=target_local_id and m.user_id=auth.uid() and m.role<>'owner' and m.status='active'
  limit 1;
  if target_trip is null then raise exception 'trip member authorization required'; end if;
  delete from public.trip_members where trip_id=target_trip and user_id=auth.uid() and role<>'owner';
end $$;

grant execute on function public.delete_trip_by_local_id(text),public.leave_trip_by_local_id(text) to authenticated;

commit;
