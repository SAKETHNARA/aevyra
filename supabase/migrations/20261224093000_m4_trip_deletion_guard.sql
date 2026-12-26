-- Proposed only. Apply after the owner deletion RPC, in a test project first.
begin;
create table public.deleted_trip_keys (
  owner_id uuid not null references auth.users(id) on delete cascade,
  local_id text not null,
  primary key (owner_id, local_id)
);
alter table public.deleted_trip_keys enable row level security;
revoke all on table public.deleted_trip_keys from public, anon, authenticated;

-- AFTER INSERT runs after unique-index waits for concurrent deletes.
-- Raising here rolls the whole insert and its associated trigger writes back.
-- UPDATE of the owner/local key tombstones the old key before checking the new
-- key. The core schema currently revokes browser UPDATE on trips, but this
-- protects future owner-authorized maintenance paths as well.
create function public.guard_deleted_trip_key() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.deleted_trip_keys(owner_id, local_id)
    values(old.owner_id, old.local_id) on conflict do nothing;
    return old;
  end if;
  if tg_op = 'UPDATE'
     and (old.owner_id is distinct from new.owner_id or old.local_id is distinct from new.local_id) then
    insert into public.deleted_trip_keys(owner_id, local_id)
    values(old.owner_id, old.local_id) on conflict do nothing;
  end if;
  if exists (select 1 from public.deleted_trip_keys d
             where d.owner_id = new.owner_id and d.local_id = new.local_id) then
    raise exception 'Deleted trip identifier cannot be reused';
  end if;
  return new;
end $$;
revoke all on function public.guard_deleted_trip_key() from public, anon, authenticated;
create trigger prevent_trip_resurrection after insert or delete or update of owner_id, local_id
on public.trips for each row execute function public.guard_deleted_trip_key();

revoke execute on function public.delete_trip_by_local_id(text), public.leave_trip_by_local_id(text) from public, anon;
grant execute on function public.delete_trip_by_local_id(text), public.leave_trip_by_local_id(text) to authenticated;
commit;
