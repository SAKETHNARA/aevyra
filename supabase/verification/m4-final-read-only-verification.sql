-- Read-only verification package. Run only against an owner-approved,
-- disposable or production database after the migration plan is approved.
-- This file intentionally contains no service-role key and performs no writes.

-- 1. RLS state. pg_tables does not expose relforcerowsecurity, so use pg_class.
select n.nspname as schema_name,
       c.relname as table_name,
       pg_get_userbyid(c.relowner) as table_owner,
       c.relrowsecurity,
       c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public'
  and c.relkind='r'
  and c.relname in ('trips','trip_days','trip_activities','trip_members','expenses','expense_splits','memories','guest_migrations','trip_public_shares','drive_connections','drive_trip_folders','drive_media','deleted_trip_keys')
order by c.relname;

-- 2. Effective table privileges, including explicit PUBLIC grants.
select table_schema, table_name, grantee, privilege_type, is_grantable
from information_schema.table_privileges
where table_schema='public'
  and table_name in ('trips','trip_days','trip_activities','trip_members','expenses','expense_splits','memories','guest_migrations','trip_public_shares','drive_connections','drive_trip_folders','drive_media','deleted_trip_keys')
order by table_name, grantee, privilege_type;

-- 3. RLS policies and their USING/WITH CHECK expressions.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname='public'
order by tablename, policyname;

-- 4. Function ownership, SECURITY DEFINER/search_path configuration and raw
-- ACL. routine_privileges expands effective EXECUTE grants for visible roles.
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_userbyid(p.proowner) as function_owner,
       p.prosecdef as security_definer,
       p.proconfig,
       p.proacl
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in ('is_trip_owner','is_trip_member','trip_role','is_trip_editor','update_trip_snapshot','reconcile_trip_snapshot','delete_trip_by_local_id','leave_trip_by_local_id','replace_expense','accept_trip_invitation','get_public_trip_preview','guard_deleted_trip_key')
order by p.proname, pg_get_function_identity_arguments(p.oid);
select routine_schema, routine_name, specific_name, grantee, privilege_type, is_grantable
from information_schema.routine_privileges
where routine_schema='public'
  and routine_name in ('is_trip_owner','is_trip_member','trip_role','is_trip_editor','update_trip_snapshot','reconcile_trip_snapshot','delete_trip_by_local_id','leave_trip_by_local_id','replace_expense','accept_trip_invitation','get_public_trip_preview','guard_deleted_trip_key')
order by routine_name, specific_name, grantee, privilege_type;

-- 5. Relevant constraints and foreign-key actions. This verifies the
-- trip_activities -> trip_days RESTRICT dependency and deletion graph.
select ns.nspname as schema_name,
       cls.relname as table_name,
       con.conname,
       case con.contype when 'p' then 'PRIMARY KEY' when 'u' then 'UNIQUE' when 'f' then 'FOREIGN KEY' when 'c' then 'CHECK' else con.contype::text end as constraint_type,
       pg_get_constraintdef(con.oid, true) as definition,
       fn.nspname as referenced_schema,
       fcls.relname as referenced_table,
       case con.confdeltype when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE' when 'n' then 'SET NULL' when 'd' then 'SET DEFAULT' else null end as delete_action
from pg_constraint con
join pg_class cls on cls.oid=con.conrelid
join pg_namespace ns on ns.oid=cls.relnamespace
left join pg_class fcls on fcls.oid=con.confrelid
left join pg_namespace fn on fn.oid=fcls.relnamespace
where ns.nspname='public'
  and cls.relname in ('trips','trip_days','trip_activities','trip_members','expenses','expense_splits','memories','guest_migrations','trip_public_shares','drive_connections','drive_trip_folders','drive_media','deleted_trip_keys')
order by cls.relname, con.conname;

-- 6. Relevant triggers and trigger functions.
select ns.nspname as schema_name,
       cls.relname as table_name,
       trg.tgname,
       trg.tgenabled,
       pg_get_triggerdef(trg.oid, true) as trigger_definition
from pg_trigger trg
join pg_class cls on cls.oid=trg.tgrelid
join pg_namespace ns on ns.oid=cls.relnamespace
where not trg.tgisinternal
  and ns.nspname='public'
  and cls.relname in ('trips','trip_days','trip_activities','trip_members','memories','deleted_trip_keys')
order by cls.relname, trg.tgname;

-- 7. Realtime publication membership.
select schemaname, tablename
from pg_publication_tables
where pubname='supabase_realtime' and schemaname='public'
order by tablename;

-- 8. Explicit deletion-guard indexes and uniqueness.
select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname='public' and tablename in ('trips','deleted_trip_keys')
order by tablename, indexname;

-- 9. Disposable-project concurrency scenarios. Execute only with ordinary
-- authenticated sessions, never a service-role token:
-- A) Concurrent deletion/reinsertion of one owner/local key: deletion and a
--    same-key insert must serialize; the insert must fail after the deletion
--    commits, and a different local_id must succeed.
-- B) Stale client restoration: a client with the deleted snapshot must fail at
--    the tombstone/revision boundary and must not recreate trips, days or acts.
-- C) Account deletion: verify auth.users deletion removes deleted_trip_keys via
--    ON DELETE CASCADE, subject to the core trips owner_id ON DELETE RESTRICT
--    dependency being resolved by the approved account-deletion workflow.
-- D) Owner/local identifier change: an owner-authorized change must tombstone
--    the old key and reject changing to an already tombstoned new key.
-- E) Existing RPC compatibility: owner delete still protects active/paused
--    journeys and writes the tombstone; member leave removes only the caller's
--    non-owner active membership and does not write a deletion tombstone.
-- F) Transactional reconciliation: two revision N+1 submissions result in one
--    success and one stale failure; a retained activity moved from an obsolete
--    day preserves its activity UUID; unchanged activities keep their revision.
-- G) Authorization: owner, editor, viewer, removed member, unrelated user and
--    anonymous visitor are tested against reads, writes, direct child writes,
--    old snapshot RPCs and the new reconcile RPC.
