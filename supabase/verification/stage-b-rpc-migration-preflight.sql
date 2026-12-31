-- Aevyra Stage B: minimal read-only preflight.
-- Run this before the owner-approved correction package.
-- It uses PostgreSQL catalog identities and performs no writes.

with
required_rpcs(object_name, identity_signature, expected) as (
  values
    ('is_trip_owner', 'public.is_trip_owner(uuid)', 'core owner RPC'),
    ('is_trip_member', 'public.is_trip_member(uuid)', 'core membership RPC'),
    ('trip_role', 'public.trip_role(uuid)', 'core role RPC'),
    ('is_trip_editor', 'public.is_trip_editor(uuid)', 'core editor RPC'),
    ('update_trip_snapshot', 'public.update_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz)', 'core snapshot RPC'),
    ('replace_expense', 'public.replace_expense(uuid,text,uuid,bigint,jsonb,jsonb)', 'core expense RPC'),
    ('accept_trip_invitation', 'public.accept_trip_invitation(text)', 'core invitation RPC'),
    ('get_public_trip_preview', 'public.get_public_trip_preview(text)', 'core public projection RPC'),
    ('delete_trip_by_local_id', 'public.delete_trip_by_local_id(text)', 'owner deletion RPC'),
    ('leave_trip_by_local_id', 'public.leave_trip_by_local_id(text)', 'member leave RPC'),
    ('reconcile_trip_snapshot', 'public.reconcile_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz,jsonb,jsonb)', 'M4 reconciliation RPC'),
    ('guard_deleted_trip_key', 'public.guard_deleted_trip_key()', 'M4 deletion guard function')
),
checks as (
  select 'rpc'::text as category, r.identity_signature as object_name,
         r.expected || '; exact catalog identity' as expected,
         case when p.oid is null then 'missing'
              else 'oid=' || p.oid::text || '; security_definer=' || p.prosecdef::text ||
                   '; config=' || coalesce(array_to_string(p.proconfig,','), '-') end as actual,
         case when p.oid is null then 'FAIL'
              when p.prosecdef then 'PASS' else 'REVIEW' end as status
  from required_rpcs r
  left join pg_proc p on p.oid=to_regprocedure(r.identity_signature)

  union all

  select 'table', 'public.deleted_trip_keys',
         'M4 tombstone table may be absent before correction',
         case when to_regclass('public.deleted_trip_keys') is null then 'missing' else 'exists' end,
         case when to_regclass('public.deleted_trip_keys') is null then 'REVIEW' else 'PASS' end

  union all

  select 'trigger', 'public.trips.prevent_trip_resurrection',
         'M4 resurrection guard trigger may be absent before correction',
         coalesce((select pg_get_triggerdef(t.oid,true)
                   from pg_trigger t
                   where t.tgrelid=to_regclass('public.trips')
                     and t.tgname='prevent_trip_resurrection'
                     and not t.tgisinternal), 'missing'),
         case when exists (select 1 from pg_trigger t
                           where t.tgrelid=to_regclass('public.trips')
                             and t.tgname='prevent_trip_resurrection'
                             and not t.tgisinternal) then 'PASS' else 'REVIEW' end

  union all

  select 'dependency', 'public.trips', 'required by both M4 corrections',
         case when to_regclass('public.trips') is null then 'missing' else 'exists' end,
         case when to_regclass('public.trips') is null then 'FAIL' else 'PASS' end
)
select category, object_name, expected, actual, status
from checks
order by case status when 'FAIL' then 1 when 'REVIEW' then 2 else 3 end,
         category, object_name;
