-- Aevyra Stage B: guarded, transaction-safe M4 correction package.
--
-- OWNER APPROVAL REQUIRED. Do not execute until the read-only preflight has
-- confirmed which objects are absent and the owner has reviewed this file.
-- This package preserves existing application records and performs no reset.
-- It creates only absent M4 objects, validates existing definitions, and fails
-- before changes if required core prerequisites are absent or inconsistent.

begin;

-- Refuse to repair a project whose core schema/RPC baseline is incomplete.
do $preflight$
declare
  prerequisite text;
begin
  if to_regclass('auth.users') is null or to_regclass('public.trips') is null
     or to_regclass('public.trip_days') is null
     or to_regclass('public.trip_activities') is null then
    raise exception 'Stage B correction refused: core auth/trip tables are missing';
  end if;

  foreach prerequisite in array array[
    'public.is_trip_owner(uuid)',
    'public.is_trip_member(uuid)',
    'public.trip_role(uuid)',
    'public.is_trip_editor(uuid)',
    'public.update_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz)',
    'public.replace_expense(uuid,text,uuid,bigint,jsonb,jsonb)',
    'public.accept_trip_invitation(text)',
    'public.get_public_trip_preview(text)'
  ] loop
    if to_regprocedure(prerequisite) is null then
      raise exception 'Stage B correction refused: required baseline RPC is missing: %', prerequisite;
    end if;
  end loop;
end
$preflight$;

-- The owner-deletion migration replaces the legacy owner-membership trigger
-- function. Install that authoritative compatibility version only when the
-- function is absent or still has the known legacy core implementation.
do $owner_guard$
declare
  owner_guard_oid oid;
  owner_guard_def text;
begin
  owner_guard_oid := to_regprocedure('public.guard_owner_membership()');
  if owner_guard_oid is null then
    execute $sql$
      create function public.guard_owner_membership()
      returns trigger
      language plpgsql
      security definer
      set search_path=pg_catalog,public
      as $body$
      begin
        if (tg_op='DELETE' and old.role='owner' and current_setting('aevyra.owner_deletion', true) is distinct from 'on')
           or (tg_op='UPDATE' and old.role='owner') then
          raise exception 'canonical owner membership cannot be changed';
        end if;
        if tg_op<>'DELETE' and new.role='owner'
           and (current_setting('aevyra.owner_bootstrap',true) is distinct from 'on'
                or new.user_id is distinct from (select owner_id from public.trips where id=new.trip_id)) then
          raise exception 'only the trip owner may be the canonical owner';
        end if;
        if tg_op='DELETE' then return old; end if;
        return new;
      end
      $body$
    $sql$;
  else
    select pg_get_functiondef(p.oid) into owner_guard_def
    from pg_proc p where p.oid=owner_guard_oid;
    if owner_guard_def not ilike '%canonical owner membership cannot be changed%'
       or owner_guard_def not ilike '%only the trip owner may be the canonical owner%' then
      raise exception 'Stage B correction refused: existing owner-membership guard is incompatible';
    end if;
    if owner_guard_def not ilike '%aevyra.owner_deletion%' then
      execute $sql$
        create or replace function public.guard_owner_membership()
        returns trigger
        language plpgsql
        security definer
        set search_path=pg_catalog,public
        as $body$
        begin
          if (tg_op='DELETE' and old.role='owner' and current_setting('aevyra.owner_deletion', true) is distinct from 'on')
             or (tg_op='UPDATE' and old.role='owner') then
            raise exception 'canonical owner membership cannot be changed';
          end if;
          if tg_op<>'DELETE' and new.role='owner'
             and (current_setting('aevyra.owner_bootstrap',true) is distinct from 'on'
                  or new.user_id is distinct from (select owner_id from public.trips where id=new.trip_id)) then
            raise exception 'only the trip owner may be the canonical owner';
          end if;
          if tg_op='DELETE' then return old; end if;
          return new;
        end
        $body$
      $sql$;
    end if;
  end if;
end
$owner_guard$;

-- Install the authoritative owner deletion RPC only when its exact identity is
-- absent. Existing definitions must have the authoritative signature, security
-- posture and deletion markers or the package fails without changing them.
do $delete_rpc$
declare
  rpc_oid oid;
  rpc_def text;
  rpc_args text;
  rpc_config text;
begin
  rpc_oid := to_regprocedure('public.delete_trip_by_local_id(text)');
  if rpc_oid is null then
    execute $sql$
      create function public.delete_trip_by_local_id(target_local_id text)
      returns void
      language plpgsql
      security definer
      set search_path=pg_catalog,public
      as $body$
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
      end
      $body$
    $sql$;
  else
    select pg_get_functiondef(p.oid), pg_get_function_arguments(p.oid),
           coalesce(array_to_string(p.proconfig,','), '')
      into rpc_def, rpc_args, rpc_config
    from pg_proc p where p.oid=rpc_oid;
    if rpc_args <> 'target_local_id text'
       or rpc_def not ilike '%trip owner authorization required%'
       or rpc_def not ilike '%active journey must be completed or cancelled before deletion%'
       or rpc_def not ilike '%delete from public.drive_media%'
       or rpc_def not ilike '%trip deletion was not confirmed%'
       or rpc_config not like '%search_path=pg_catalog,public%'
       or not (select p.prosecdef from pg_proc p where p.oid=rpc_oid) then
      raise exception 'Stage B correction refused: existing delete RPC is incompatible';
    end if;
  end if;
end
$delete_rpc$;

-- Install the authoritative member-leave RPC only when absent.
do $leave_rpc$
declare
  rpc_oid oid;
  rpc_def text;
  rpc_args text;
  rpc_config text;
begin
  rpc_oid := to_regprocedure('public.leave_trip_by_local_id(text)');
  if rpc_oid is null then
    execute $sql$
      create function public.leave_trip_by_local_id(target_local_id text)
      returns void
      language plpgsql
      security definer
      set search_path=pg_catalog,public
      as $body$
      declare target_trip uuid;
      begin
        select t.id into target_trip
        from public.trips t join public.trip_members m on m.trip_id=t.id
        where t.local_id=target_local_id and m.user_id=auth.uid()
          and m.role<>'owner' and m.status='active'
        limit 1;
        if target_trip is null then raise exception 'trip member authorization required'; end if;
        delete from public.trip_members
        where trip_id=target_trip and user_id=auth.uid() and role<>'owner';
      end
      $body$
    $sql$;
  else
    select pg_get_functiondef(p.oid), pg_get_function_arguments(p.oid),
           coalesce(array_to_string(p.proconfig,','), '')
      into rpc_def, rpc_args, rpc_config
    from pg_proc p where p.oid=rpc_oid;
    if rpc_args <> 'target_local_id text'
       or rpc_def not ilike '%trip member authorization required%'
       or rpc_def not ilike '%m.role<>''owner''%'
       or rpc_config not like '%search_path=pg_catalog,public%'
       or not (select p.prosecdef from pg_proc p where p.oid=rpc_oid) then
      raise exception 'Stage B correction refused: existing leave RPC is incompatible';
    end if;
  end if;
end
$leave_rpc$;

-- Verify the two repair targets before installing dependent M4 objects.
do $rpc_postcheck$
begin
  if to_regprocedure('public.delete_trip_by_local_id(text)') is null
     or to_regprocedure('public.leave_trip_by_local_id(text)') is null then
    raise exception 'Stage B correction refused: owner RPC installation was not confirmed';
  end if;
end
$rpc_postcheck$;

-- Create the deletion tombstone table only when absent. If an existing object
-- has an incompatible shape, fail rather than altering it.
do $deleted_table$
begin
  if to_regclass('public.deleted_trip_keys') is null then
    execute $sql$
      create table public.deleted_trip_keys (
        owner_id uuid not null references auth.users(id) on delete cascade,
        local_id text not null,
        primary key (owner_id, local_id)
      )
    $sql$;
  else
    if not exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='deleted_trip_keys'
        and column_name in ('owner_id','local_id')
      group by table_schema, table_name
      having count(*)=2
    ) then
      raise exception 'Stage B correction refused: deleted_trip_keys has an incompatible column shape';
    end if;
    if not exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.deleted_trip_keys')
        and c.contype='p'
        and pg_get_constraintdef(c.oid,true)='PRIMARY KEY (owner_id, local_id)'
    ) then
      raise exception 'Stage B correction refused: deleted_trip_keys has no compatible primary key';
    end if;
    if not exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.deleted_trip_keys')
        and c.contype='f'
        and lower(pg_get_constraintdef(c.oid,true)) like '%foreign key (owner_id) references auth.users(id) on delete cascade%'
    ) then
      raise exception 'Stage B correction refused: deleted_trip_keys owner foreign key is incompatible';
    end if;
  end if;
end
$deleted_table$;

alter table public.deleted_trip_keys enable row level security;
revoke all on table public.deleted_trip_keys from public, anon, authenticated;

-- Create the guard function only if absent. An existing function is accepted
-- only when its security posture and core guard behavior match the M4 design.
do $guard_function$
declare
  guard_oid oid;
  guard_def text;
  guard_config text;
begin
  guard_oid := to_regprocedure('public.guard_deleted_trip_key()');
  if guard_oid is null then
    execute $sql$
      create function public.guard_deleted_trip_key() returns trigger
      language plpgsql security definer
      set search_path=pg_catalog,public
      as $body$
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
      end
      $body$
    $sql$;
  else
    select pg_get_functiondef(p.oid), coalesce(array_to_string(p.proconfig,','),'')
      into guard_def, guard_config
    from pg_proc p where p.oid=guard_oid;
    if guard_def not ilike '%deleted_trip_keys%'
       or guard_def not ilike '%Deleted trip identifier cannot be reused%'
       or not (guard_config like '%search_path=pg_catalog,public%'
               or guard_config like '%search_path=pg_catalog, public%')
       or not (select p.prosecdef from pg_proc p where p.oid=guard_oid) then
      raise exception 'Stage B correction refused: existing guard function is incompatible';
    end if;
  end if;
end
$guard_function$;

revoke all on function public.guard_deleted_trip_key() from public, anon, authenticated;

-- Create the trigger only when absent. A present trigger with a different
-- event/function definition causes a safe failure instead of replacement.
do $guard_trigger$
declare
  trigger_def text;
  normalized_def text;
begin
  select pg_get_triggerdef(t.oid,true) into trigger_def
  from pg_trigger t
  where t.tgrelid=to_regclass('public.trips')
    and t.tgname='prevent_trip_resurrection'
    and not t.tgisinternal;

  if trigger_def is null then
    execute $sql$
      create trigger prevent_trip_resurrection
      after insert or delete or update of owner_id, local_id
      on public.trips for each row
      execute function public.guard_deleted_trip_key()
    $sql$;
  else
    normalized_def := regexp_replace(lower(trigger_def), '\s+', ' ', 'g');
    if normalized_def not like '%after insert or delete or update of owner_id, local_id on public.trips%'
       or normalized_def not like '%execute function public.guard_deleted_trip_key()%'
    then
      raise exception 'Stage B correction refused: existing resurrection trigger is incompatible';
    end if;
  end if;
end
$guard_trigger$;

-- The reconciliation RPC is the only M4 function that may be created here.
-- If present, its body is validated and left untouched. If absent, the exact
-- reviewed M4 implementation is installed after the core preconditions above.
do $reconciliation$
declare
  reconcile_oid oid;
  reconcile_def text;
begin
  reconcile_oid := to_regprocedure('public.reconcile_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz,jsonb,jsonb)');
  if reconcile_oid is null then
    execute $sql$
      create function public.reconcile_trip_snapshot(
        target_trip uuid,
        expected_revision integer,
        next_title text,
        next_status text,
        next_budget_paise bigint,
        next_data jsonb,
        next_updated_at timestamptz,
        next_days jsonb,
        next_activities jsonb
      ) returns uuid
      language plpgsql security definer
      set search_path=pg_catalog,public
      as $body$
      declare
        saved_id uuid;
        item jsonb;
        resolved_day_id uuid;
        previous_activity_revision integer;
        previous_activity_day_id uuid;
        previous_activity_place_id text;
        previous_activity_title text;
        previous_activity_arrival text;
        previous_activity_departure text;
        previous_activity_data jsonb;
        day_count integer;
        activity_count integer;
        snapshot_day_count integer;
        snapshot_activity_count integer;
        max_existing_day_number integer;
      begin
        if auth.uid() is null or not public.is_trip_owner(target_trip) then
          raise exception 'trip owner authorization required';
        end if;
        if expected_revision is null or expected_revision < 1
           or next_title is null or length(btrim(next_title)) not between 1 and 240
           or next_status is null or next_status not in ('upcoming','active','completed','shared')
           or next_budget_paise is null or next_budget_paise < 0
           or next_updated_at is null then
          raise exception 'malformed trip snapshot metadata';
        end if;
        if next_data is null or jsonb_typeof(next_data) <> 'object'
           or next_days is null or jsonb_typeof(next_days) <> 'array'
           or next_activities is null or jsonb_typeof(next_activities) <> 'array' then
          raise exception 'trip snapshot and child payloads must be non-null JSON objects/arrays';
        end if;
        if pg_column_size(next_data) > 4194304
           or pg_column_size(next_days) > 1048576
           or pg_column_size(next_activities) > 4194304 then
          raise exception 'trip snapshot payload is too large';
        end if;

        day_count := jsonb_array_length(next_days);
        activity_count := jsonb_array_length(next_activities);
        if day_count > 60 or activity_count > 1800 then
          raise exception 'trip snapshot child count exceeds the supported limit';
        end if;
        if next_data->'days' is null or jsonb_typeof(next_data->'days') <> 'array' then
          raise exception 'authoritative snapshot days are missing or malformed';
        end if;
        snapshot_day_count := jsonb_array_length(next_data->'days');
        if snapshot_day_count <> day_count then
          raise exception 'authoritative and normalized day counts differ';
        end if;
        if exists(select 1 from jsonb_array_elements(next_days) value where jsonb_typeof(value) <> 'object')
           or exists(select 1 from jsonb_array_elements(next_activities) value where jsonb_typeof(value) <> 'object')
           or exists(select 1 from jsonb_array_elements(next_data->'days') value
                     where jsonb_typeof(value) <> 'object'
                       or jsonb_typeof(coalesce(value->'activities','[]'::jsonb)) <> 'array') then
          raise exception 'trip child payload contains a non-object or malformed activities array';
        end if;
        if exists(select 1 from jsonb_array_elements(next_days) value group by value->>'local_id' having count(*) > 1)
           or exists(select 1 from jsonb_array_elements(next_activities) value group by value->>'local_id' having count(*) > 1)
           or exists(select 1 from jsonb_array_elements(next_data->'days') value group by value->>'id' having count(*) > 1) then
          raise exception 'trip child local identifiers must be unique';
        end if;

        for item in select * from jsonb_array_elements(next_days) loop
          if nullif(item->>'local_id','') is null or length(item->>'local_id') > 120
             or nullif(item->>'title','') is null or length(item->>'title') > 240
             or nullif(item->>'destination_name','') is null or length(item->>'destination_name') > 240
             or not (item ? 'day_number') or item->>'day_number' !~ '^[1-9][0-9]{0,6}$'
             or (item->>'day_number')::integer > 1000000
             or (item ? 'locked' and item->>'locked' not in ('true','false'))
             or (item ? 'date_iso' and nullif(item->>'date_iso','') is not null
                 and item->>'date_iso' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
            raise exception 'malformed or oversized trip day';
          end if;
          if not exists(select 1 from jsonb_array_elements(next_data->'days') value
                        where value->>'id'=item->>'local_id'
                          and value->>'title'=item->>'title'
                          and value->>'destinationName'=item->>'destination_name'
                          and value->>'dayNumber'=(item->>'day_number')
                          and coalesce(value->>'locked','false')=coalesce(item->>'locked','false')
                          and coalesce(value->>'dateIso','')=coalesce(item->>'date_iso','')) then
            raise exception 'authoritative and normalized day payloads differ';
          end if;
        end loop;

        select count(*) into snapshot_activity_count
        from jsonb_array_elements(next_data->'days') day_value
        cross join lateral jsonb_array_elements(coalesce(day_value->'activities','[]'::jsonb)) activity_value;
        if snapshot_activity_count <> activity_count then
          raise exception 'authoritative and normalized activity counts differ';
        end if;

        for item in select * from jsonb_array_elements(next_activities) loop
          if nullif(item->>'local_id','') is null or length(item->>'local_id') > 120
             or nullif(item->>'day_local_id','') is null or length(item->>'day_local_id') > 120
             or nullif(item->>'title','') is null or length(item->>'title') > 500
             or nullif(item->>'arrival_time','') is null or length(item->>'arrival_time') > 16
             or nullif(item->>'departure_time','') is null or length(item->>'departure_time') > 16
             or item->'data' is null or jsonb_typeof(item->'data') <> 'object'
             or pg_column_size(item->'data') > 131072 then
            raise exception 'malformed or oversized trip activity';
          end if;
          if not exists(select 1 from jsonb_array_elements(next_data->'days') day_value
                        cross join lateral jsonb_array_elements(coalesce(day_value->'activities','[]'::jsonb)) activity_value
                        where day_value->>'id'=item->>'day_local_id'
                          and activity_value->>'id'=item->>'local_id'
                          and activity_value->>'title'=item->>'title'
                          and activity_value->>'arrivalTime'=item->>'arrival_time'
                          and activity_value->>'departureTime'=item->>'departure_time'
                          and coalesce(activity_value->>'placeId','')=coalesce(item->>'place_id','')
                          and activity_value=item->'data') then
            raise exception 'authoritative and normalized activity payloads differ';
          end if;
          if not exists(select 1 from jsonb_array_elements(next_days) day_value
                        where day_value->>'local_id'=item->>'day_local_id') then
            raise exception 'activity references a missing trip day';
          end if;
        end loop;

        select max(day_number) into max_existing_day_number
        from public.trip_days where trip_id=target_trip;
        if coalesce(max_existing_day_number,0) > 1000000 then
          raise exception 'existing day number is incompatible with reconciliation offset';
        end if;

        select id into saved_id
        from public.trips
        where id=target_trip and owner_id=auth.uid() and revision=expected_revision
        for update;
        if saved_id is null then raise exception 'stale trip revision'; end if;

        update public.trips
        set title=next_title, status=next_status, budget_paise=next_budget_paise,
            data=next_data, revision=expected_revision+1, updated_at=next_updated_at
        where id=saved_id and owner_id=auth.uid() and revision=expected_revision;
        if not found then raise exception 'stale trip revision'; end if;

        update public.trip_days set day_number=day_number+1000000 where trip_id=saved_id;
        delete from public.trip_activities activity
        where activity.trip_id=saved_id and not exists(
          select 1 from jsonb_array_elements(next_activities) value
          where value->>'local_id'=activity.local_id);

        for item in select * from jsonb_array_elements(next_days) loop
          insert into public.trip_days(trip_id,local_id,day_number,date_iso,title,destination_name,locked)
          values(saved_id,item->>'local_id',(item->>'day_number')::integer,
                 nullif(item->>'date_iso','')::date,item->>'title',
                 item->>'destination_name',coalesce((item->>'locked')::boolean,false))
          on conflict(trip_id,local_id) do update set
            day_number=excluded.day_number, date_iso=excluded.date_iso,
            title=excluded.title, destination_name=excluded.destination_name,
            locked=excluded.locked;
        end loop;

        for item in select * from jsonb_array_elements(next_activities) loop
          select id into resolved_day_id from public.trip_days
          where trip_id=saved_id and local_id=item->>'day_local_id';
          if resolved_day_id is null then raise exception 'activity day was not persisted'; end if;

          select revision,day_id,place_id,title,arrival_time,departure_time,data
            into previous_activity_revision,previous_activity_day_id,
                 previous_activity_place_id,previous_activity_title,
                 previous_activity_arrival,previous_activity_departure,
                 previous_activity_data
          from public.trip_activities
          where trip_id=saved_id and local_id=item->>'local_id' for update;

          if previous_activity_revision is null then
            insert into public.trip_activities(trip_id,day_id,local_id,place_id,title,arrival_time,departure_time,data,revision)
            values(saved_id,resolved_day_id,item->>'local_id',nullif(item->>'place_id',''),
                   item->>'title',item->>'arrival_time',item->>'departure_time',item->'data',1);
          elsif previous_activity_day_id is distinct from resolved_day_id
             or previous_activity_place_id is distinct from nullif(item->>'place_id','')
             or previous_activity_title is distinct from item->>'title'
             or previous_activity_arrival is distinct from item->>'arrival_time'
             or previous_activity_departure is distinct from item->>'departure_time'
             or previous_activity_data is distinct from item->'data' then
            update public.trip_activities
            set day_id=resolved_day_id, place_id=nullif(item->>'place_id',''),
                title=item->>'title', arrival_time=item->>'arrival_time',
                departure_time=item->>'departure_time', data=item->'data',
                revision=previous_activity_revision+1
            where trip_id=saved_id and local_id=item->>'local_id';
          end if;
        end loop;

        delete from public.trip_days day_row
        where day_row.trip_id=saved_id and not exists(
          select 1 from jsonb_array_elements(next_days) value
          where value->>'local_id'=day_row.local_id);
        return saved_id;
      end
      $body$
    $sql$;
  else
    select pg_get_functiondef(p.oid) into reconcile_def
    from pg_proc p where p.oid=reconcile_oid;
    if reconcile_def not ilike '%trip snapshot child count exceeds the supported limit%'
       or reconcile_def not ilike '%reconcile_trip_snapshot%'
       or not (select p.prosecdef from pg_proc p where p.oid=reconcile_oid) then
      raise exception 'Stage B correction refused: existing reconciliation RPC is incompatible';
    end if;
  end if;
end
$reconciliation$;

-- Apply only the reviewed M4 privilege boundary.
revoke execute on function public.update_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz) from public, anon, authenticated;
revoke all on function public.reconcile_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.reconcile_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz,jsonb,jsonb) to authenticated;
revoke execute on function public.delete_trip_by_local_id(text), public.leave_trip_by_local_id(text) from public, anon;
grant execute on function public.delete_trip_by_local_id(text), public.leave_trip_by_local_id(text) to authenticated;

commit;
