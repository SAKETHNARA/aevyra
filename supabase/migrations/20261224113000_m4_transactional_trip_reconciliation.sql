-- Prepared locally for owner approval. Do not execute remotely without an
-- approved disposable-project rehearsal and the read-only verification file.
--
-- This RPC is the owner-only aggregate-save path for an existing trip. It
-- validates the authoritative JSON against the normalized child payload,
-- locks the expected snapshot revision, preserves existing activity UUIDs,
-- moves retained activities before deleting obsolete days, and does not touch
-- expenses, settlements, memories, memberships, invitations or history.
begin;

create or replace function public.reconcile_trip_snapshot(
  target_trip uuid,
  expected_revision integer,
  next_title text,
  next_status text,
  next_budget_paise bigint,
  next_data jsonb,
  next_updated_at timestamptz,
  next_days jsonb,
  next_activities jsonb
)
returns uuid
language plpgsql
security definer
set search_path=pg_catalog,public
as $$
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
  if exists(
    select 1 from jsonb_array_elements(next_days) value
    where jsonb_typeof(value) <> 'object'
  ) or exists(
    select 1 from jsonb_array_elements(next_activities) value
    where jsonb_typeof(value) <> 'object'
  ) or exists(
    select 1 from jsonb_array_elements(next_data->'days') value
    where jsonb_typeof(value) <> 'object'
      or jsonb_typeof(coalesce(value->'activities','[]'::jsonb)) <> 'array'
  ) then
    raise exception 'trip child payload contains a non-object or malformed activities array';
  end if;
  if exists(
    select 1 from jsonb_array_elements(next_days) value
    group by value->>'local_id' having count(*) > 1
  ) or exists(
    select 1 from jsonb_array_elements(next_activities) value
    group by value->>'local_id' having count(*) > 1
  ) or exists(
    select 1 from jsonb_array_elements(next_data->'days') value
    group by value->>'id' having count(*) > 1
  ) then
    raise exception 'trip child local identifiers must be unique';
  end if;

  for item in select * from jsonb_array_elements(next_days) loop
    if nullif(item->>'local_id','') is null
       or length(item->>'local_id') > 120
       or nullif(item->>'title','') is null
       or length(item->>'title') > 240
       or nullif(item->>'destination_name','') is null
       or length(item->>'destination_name') > 240
       or not (item ? 'day_number')
       or item->>'day_number' !~ '^[1-9][0-9]{0,6}$'
       or (item->>'day_number')::integer > 1000000
       or (item ? 'locked' and item->>'locked' not in ('true','false'))
       or (item ? 'date_iso' and nullif(item->>'date_iso','') is not null
           and item->>'date_iso' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
      raise exception 'malformed or oversized trip day';
    end if;
    if not exists(
      select 1 from jsonb_array_elements(next_data->'days') value
      where value->>'id'=item->>'local_id'
        and value->>'title'=item->>'title'
        and value->>'destinationName'=item->>'destination_name'
        and value->>'dayNumber'=(item->>'day_number')
        and coalesce(value->>'locked','false')=coalesce(item->>'locked','false')
        and coalesce(value->>'dateIso','')=coalesce(item->>'date_iso','')
    ) then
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
    if nullif(item->>'local_id','') is null
       or length(item->>'local_id') > 120
       or nullif(item->>'day_local_id','') is null
       or length(item->>'day_local_id') > 120
       or nullif(item->>'title','') is null
       or length(item->>'title') > 500
       or nullif(item->>'arrival_time','') is null
       or length(item->>'arrival_time') > 16
       or nullif(item->>'departure_time','') is null
       or length(item->>'departure_time') > 16
       or item->'data' is null
       or jsonb_typeof(item->'data') <> 'object'
       or pg_column_size(item->'data') > 131072 then
      raise exception 'malformed or oversized trip activity';
    end if;
    if not exists(
      select 1
      from jsonb_array_elements(next_data->'days') day_value
      cross join lateral jsonb_array_elements(coalesce(day_value->'activities','[]'::jsonb)) activity_value
      where day_value->>'id'=item->>'day_local_id'
        and activity_value->>'id'=item->>'local_id'
        and activity_value->>'title'=item->>'title'
        and activity_value->>'arrivalTime'=item->>'arrival_time'
        and activity_value->>'departureTime'=item->>'departure_time'
        and coalesce(activity_value->>'placeId','')=coalesce(item->>'place_id','')
        and activity_value=item->'data'
    ) then
      raise exception 'authoritative and normalized activity payloads differ';
    end if;
    if not exists(
      select 1 from jsonb_array_elements(next_days) day_value
      where day_value->>'local_id'=item->>'day_local_id'
    ) then
      raise exception 'activity references a missing trip day';
    end if;
  end loop;

  select max(day_number) into max_existing_day_number
  from public.trip_days
  where trip_id=target_trip;
  if coalesce(max_existing_day_number,0) > 1000000 then
    raise exception 'existing day number is incompatible with reconciliation offset';
  end if;

  select id into saved_id
  from public.trips
  where id=target_trip and owner_id=auth.uid() and revision=expected_revision
  for update;
  if saved_id is null then
    raise exception 'stale trip revision';
  end if;

  update public.trips
  set title=next_title,
      status=next_status,
      budget_paise=next_budget_paise,
      data=next_data,
      revision=expected_revision+1,
      updated_at=next_updated_at
  where id=saved_id and owner_id=auth.uid() and revision=expected_revision;
  if not found then raise exception 'stale trip revision'; end if;

  -- The core schema uses ON DELETE RESTRICT for (trip_id, day_id). Shift day
  -- numbers, remove only obsolete activities, upsert all desired days, then
  -- move retained activities before deleting obsolete days.
  update public.trip_days
  set day_number=day_number+1000000
  where trip_id=saved_id;

  delete from public.trip_activities activity
  where activity.trip_id=saved_id
    and not exists(
      select 1 from jsonb_array_elements(next_activities) value
      where value->>'local_id'=activity.local_id
    );

  for item in select * from jsonb_array_elements(next_days) loop
    insert into public.trip_days(trip_id,local_id,day_number,date_iso,title,destination_name,locked)
    values(
      saved_id,
      item->>'local_id',
      (item->>'day_number')::integer,
      nullif(item->>'date_iso','')::date,
      item->>'title',
      item->>'destination_name',
      coalesce((item->>'locked')::boolean,false)
    )
    on conflict(trip_id,local_id) do update set
      day_number=excluded.day_number,
      date_iso=excluded.date_iso,
      title=excluded.title,
      destination_name=excluded.destination_name,
      locked=excluded.locked;
  end loop;

  for item in select * from jsonb_array_elements(next_activities) loop
    select id into resolved_day_id
    from public.trip_days
    where trip_id=saved_id and local_id=item->>'day_local_id';
    if resolved_day_id is null then raise exception 'activity day was not persisted'; end if;

    select revision,day_id,place_id,title,arrival_time,departure_time,data
      into previous_activity_revision,previous_activity_day_id,previous_activity_place_id,
           previous_activity_title,previous_activity_arrival,previous_activity_departure,
           previous_activity_data
    from public.trip_activities
    where trip_id=saved_id and local_id=item->>'local_id'
    for update;

    if previous_activity_revision is null then
      insert into public.trip_activities(trip_id,day_id,local_id,place_id,title,arrival_time,departure_time,data,revision)
      values(saved_id,resolved_day_id,item->>'local_id',nullif(item->>'place_id',''),item->>'title',item->>'arrival_time',item->>'departure_time',item->'data',1);
    elsif previous_activity_day_id is distinct from resolved_day_id
       or previous_activity_place_id is distinct from nullif(item->>'place_id','')
       or previous_activity_title is distinct from item->>'title'
       or previous_activity_arrival is distinct from item->>'arrival_time'
       or previous_activity_departure is distinct from item->>'departure_time'
       or previous_activity_data is distinct from item->'data' then
      -- Update by local id, never replace the existing database UUID. A
      -- revision changes only when an activity value or day actually changes.
      update public.trip_activities
      set day_id=resolved_day_id,
          place_id=nullif(item->>'place_id',''),
          title=item->>'title',
          arrival_time=item->>'arrival_time',
          departure_time=item->>'departure_time',
          data=item->'data',
          revision=previous_activity_revision+1
      where trip_id=saved_id and local_id=item->>'local_id';
    end if;
  end loop;

  -- Retained activities have now been moved to their desired day ids, so the
  -- FK permits removal of obsolete day rows.
  delete from public.trip_days day_row
  where day_row.trip_id=saved_id
    and not exists(
      select 1 from jsonb_array_elements(next_days) value
      where value->>'local_id'=day_row.local_id
    );
  return saved_id;
end $$;

-- Older clients must not use the snapshot-only RPC for aggregate saves. It is
-- intentionally disabled for browser roles; direct child writes remain in the
-- existing editor-compatible grants and are reported/verified separately.
revoke execute on function public.update_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz) from public,anon,authenticated;
revoke all on function public.reconcile_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.reconcile_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz,jsonb,jsonb) to authenticated;
commit;
