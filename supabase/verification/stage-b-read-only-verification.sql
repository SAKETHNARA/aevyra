-- Aevyra Stage B: consolidated read-only Supabase verification.
-- Run once in the owner-approved Supabase SQL Editor.
-- This query performs no writes and returns no credentials, tokens, or media.
-- Every check is returned in one result table with the columns:
-- category, object_name, expected, actual, status.

with
required_tables(table_name) as (
  values
    ('profiles'), ('trips'), ('trip_days'), ('trip_activities'),
    ('trip_members'), ('trip_invitations'), ('saved_destinations'),
    ('expenses'), ('expense_splits'), ('trip_budgets'), ('trip_polls'),
    ('trip_poll_options'), ('trip_poll_votes'), ('trip_suggestions'),
    ('trip_history'), ('journey_sessions'), ('memories'),
    ('guest_migrations'), ('trip_public_shares'), ('trip_settlements'),
    ('drive_connections'), ('drive_trip_folders'), ('drive_media'),
    ('deleted_trip_keys')
),
required_columns(table_name, column_name) as (
  values
    ('profiles','id'), ('trips','id'), ('trips','owner_id'),
    ('trips','local_id'), ('trips','revision'), ('trip_days','trip_id'),
    ('trip_activities','trip_id'), ('trip_activities','day_id'),
    ('trip_members','trip_id'), ('trip_members','user_id'),
    ('memories','trip_id'), ('memories','owner_id'),
    ('drive_connections','user_id'), ('drive_connections','google_email'),
    ('drive_connections','encrypted_refresh_token'), ('drive_connections','root_folder_id'),
    ('drive_trip_folders','user_id'), ('drive_trip_folders','trip_local_id'),
    ('drive_trip_folders','folder_id'), ('drive_media','user_id'),
    ('drive_media','trip_local_id'), ('drive_media','memory_local_id'),
    ('drive_media','drive_file_id'),
    ('deleted_trip_keys','owner_id'), ('deleted_trip_keys','local_id')
),
required_policies(table_name, policy_name, expected_cmd) as (
  values
    ('profiles','profiles_self','ALL'),
    ('trips','trips_member_select','SELECT'),
    ('trips','trips_owner_insert','INSERT'),
    ('trips','trips_owner_delete','DELETE'),
    ('trip_days','trip_days_member_select','SELECT'),
    ('trip_days','trip_days_editor_write','ALL'),
    ('trip_activities','trip_activities_member_select','SELECT'),
    ('trip_activities','trip_activities_editor_write','ALL'),
    ('trip_members','members_member_select','SELECT'),
    ('trip_members','members_owner_write','INSERT'),
    ('trip_members','members_owner_update','UPDATE'),
    ('trip_members','members_owner_delete','DELETE'),
    ('saved_destinations','saved_self','ALL'),
    ('trip_invitations','invitations_owner_read','SELECT'),
    ('expenses','expenses_member_read','SELECT'),
    ('expense_splits','splits_member_read','SELECT'),
    ('trip_budgets','budgets_member_read','SELECT'),
    ('trip_budgets','budgets_editor_write','ALL'),
    ('trip_polls','polls_member_read','SELECT'),
    ('trip_polls','polls_editor_write','ALL'),
    ('trip_poll_options','options_member_read','SELECT'),
    ('trip_poll_options','options_editor_write','ALL'),
    ('trip_poll_votes','votes_member_read','SELECT'),
    ('trip_suggestions','suggestions_member_read','SELECT'),
    ('trip_suggestions','suggestions_editor_write','ALL'),
    ('trip_history','history_member_read','SELECT'),
    ('trip_history','history_editor_insert','INSERT'),
    ('journey_sessions','journey_member_read','SELECT'),
    ('journey_sessions','journey_editor_write','ALL'),
    ('trip_settlements','settlements_member_read','SELECT'),
    ('trip_settlements','settlements_editor_write','ALL'),
    ('memories','memories_read','SELECT'),
    ('memories','memories_insert','INSERT'),
    ('memories','memories_update','UPDATE'),
    ('memories','memories_delete','DELETE'),
    ('guest_migrations','migrations_self','ALL'),
    ('trip_public_shares','public_share_owner','ALL')
),
required_rpcs(function_name, identity_signature, auth_expected, anon_expected) as (
  values
    ('is_trip_owner','public.is_trip_owner(uuid)',true,false),
    ('is_trip_member','public.is_trip_member(uuid)',true,false),
    ('trip_role','public.trip_role(uuid)',true,false),
    ('is_trip_editor','public.is_trip_editor(uuid)',true,false),
    ('update_trip_snapshot','public.update_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz)',false,false),
    ('reconcile_trip_snapshot','public.reconcile_trip_snapshot(uuid,integer,text,text,bigint,jsonb,timestamptz,jsonb,jsonb)',true,false),
    ('delete_trip_by_local_id','public.delete_trip_by_local_id(text)',true,false),
    ('leave_trip_by_local_id','public.leave_trip_by_local_id(text)',true,false),
    ('replace_expense','public.replace_expense(uuid,text,uuid,bigint,jsonb,jsonb)',true,false),
    ('accept_trip_invitation','public.accept_trip_invitation(text)',true,false),
    ('get_public_trip_preview','public.get_public_trip_preview(text)',true,true),
    ('guard_deleted_trip_key','public.guard_deleted_trip_key()',false,false)
),
required_triggers(table_name, trigger_name) as (
  values
    ('trips','trips_bootstrap_owner'),
    ('trip_members','trip_members_owner_guard'),
    ('trip_members','trip_members_identity_guard'),
    ('memories','memories_identity_guard'),
    ('trip_history','trip_history_actor_guard'),
    ('trip_suggestions','trip_suggestions_actor_guard'),
    ('trip_polls','trip_polls_actor_guard'),
    ('trips','trips_revision_guard'),
    ('trip_activities','activities_revision_guard'),
    ('trip_budgets','budgets_revision_guard'),
    ('journey_sessions','journey_revision_guard'),
    ('trips','prevent_trip_resurrection')
),
constraint_rules(rule_name, table_name, definition_fragment, expected) as (
  values
    ('trips owner identity','trips','owner_id%auth.users%on delete restrict','owner_id references auth.users with ON DELETE RESTRICT'),
    ('trip activities day ownership','trip_activities','trip_id%day_id%trip_days%on delete restrict','composite trip/day FK with ON DELETE RESTRICT'),
    ('expenses payer membership','expenses','payer_member_id%trip_members%on delete restrict','payer membership FK with ON DELETE RESTRICT'),
    ('expense split expense ownership','expense_splits','expense_id%expenses%on delete restrict','expense FK with ON DELETE RESTRICT'),
    ('expense split member ownership','expense_splits','member_id%trip_members%on delete restrict','member FK with ON DELETE RESTRICT'),
    ('memories trip ownership','memories','trip_id%trips%on delete restrict','trip FK with ON DELETE RESTRICT'),
    ('memories uploader membership','memories','uploader_member_id%trip_members%on delete restrict','uploader membership FK with ON DELETE RESTRICT'),
    ('drive connection ownership','drive_connections','user_id%auth.users%on delete cascade','user FK with ON DELETE CASCADE'),
    ('drive trip-folder ownership','drive_trip_folders','user_id%auth.users%on delete cascade','user FK with ON DELETE CASCADE'),
    ('drive media ownership','drive_media','user_id%auth.users%on delete cascade','user FK with ON DELETE CASCADE'),
    ('deleted trip-key ownership','deleted_trip_keys','owner_id%auth.users%on delete cascade','owner FK with ON DELETE CASCADE')
),
required_privileges(table_name, role_name, privilege_name, should_be_granted) as (
  values
    ('profiles','authenticated','SELECT',true), ('profiles','authenticated','INSERT',true), ('profiles','authenticated','UPDATE',true),
    ('trips','authenticated','SELECT',true), ('trips','authenticated','INSERT',true), ('trips','authenticated','UPDATE',false), ('trips','authenticated','DELETE',true),
    ('trip_days','authenticated','SELECT',true), ('trip_days','authenticated','INSERT',true), ('trip_days','authenticated','UPDATE',true), ('trip_days','authenticated','DELETE',true),
    ('trip_activities','authenticated','SELECT',true), ('trip_activities','authenticated','INSERT',true), ('trip_activities','authenticated','UPDATE',true), ('trip_activities','authenticated','DELETE',true),
    ('trip_members','authenticated','SELECT',true), ('trip_members','authenticated','INSERT',true), ('trip_members','authenticated','UPDATE',true), ('trip_members','authenticated','DELETE',true),
    ('saved_destinations','authenticated','SELECT',true), ('saved_destinations','authenticated','INSERT',true), ('saved_destinations','authenticated','UPDATE',true), ('saved_destinations','authenticated','DELETE',true),
    ('expenses','authenticated','SELECT',true), ('expense_splits','authenticated','SELECT',true),
    ('trip_invitations','authenticated','SELECT',true), ('trip_poll_votes','authenticated','SELECT',true),
    ('trip_public_shares','anon','SELECT',false), ('trip_public_shares','authenticated','SELECT',false),
    ('drive_connections','anon','SELECT',false), ('drive_connections','authenticated','SELECT',false), ('drive_connections','authenticated','INSERT',false), ('drive_connections','authenticated','UPDATE',false), ('drive_connections','authenticated','DELETE',false),
    ('drive_trip_folders','anon','SELECT',false), ('drive_trip_folders','authenticated','SELECT',false), ('drive_trip_folders','authenticated','INSERT',false), ('drive_trip_folders','authenticated','UPDATE',false), ('drive_trip_folders','authenticated','DELETE',false),
    ('drive_media','anon','SELECT',false), ('drive_media','authenticated','SELECT',false), ('drive_media','authenticated','INSERT',false), ('drive_media','authenticated','UPDATE',false), ('drive_media','authenticated','DELETE',false),
    ('deleted_trip_keys','anon','SELECT',false), ('deleted_trip_keys','authenticated','SELECT',false), ('deleted_trip_keys','authenticated','INSERT',false), ('deleted_trip_keys','authenticated','UPDATE',false), ('deleted_trip_keys','authenticated','DELETE',false),
    ('drive_connections','service_role','SELECT',true), ('drive_connections','service_role','INSERT',true), ('drive_connections','service_role','UPDATE',true), ('drive_connections','service_role','DELETE',true),
    ('drive_trip_folders','service_role','SELECT',true), ('drive_trip_folders','service_role','INSERT',true), ('drive_trip_folders','service_role','UPDATE',true), ('drive_trip_folders','service_role','DELETE',true),
    ('drive_media','service_role','SELECT',true), ('drive_media','service_role','INSERT',true), ('drive_media','service_role','UPDATE',true), ('drive_media','service_role','DELETE',true)
),
required_indexes(table_name, index_name) as (
  values
    ('trips','trips_pkey'), ('trips','trips_owner_id_local_id_key'),
    ('trip_members','trip_members_one_owner_idx'), ('trip_members','trip_members_one_active_user_idx'),
    ('trip_members','trip_members_user_idx'), ('expenses','expenses_trip_idx'),
    ('memories','memories_trip_idx'), ('memories','memories_standalone_owner_idx'),
    ('journey_sessions','journey_sessions_trip_idx'),
    ('deleted_trip_keys','deleted_trip_keys_pkey'),
    ('drive_connections','drive_connections_user_id_key'),
    ('drive_trip_folders','drive_trip_folders_user_id_trip_local_id_key'),
    ('drive_media','drive_media_user_id_memory_local_id_key')
),
required_realtime(table_name) as (
  values
    ('trips'), ('trip_days'), ('trip_activities'), ('trip_members'),
    ('trip_invitations'), ('expenses'), ('expense_splits'),
    ('trip_budgets'), ('trip_polls'), ('trip_poll_options'),
    ('trip_poll_votes'), ('trip_suggestions'), ('trip_history'),
    ('journey_sessions'), ('memories'), ('trip_settlements')
),
checks as (
  select 'table'::text as category, r.table_name as object_name,
         'table exists with RLS enabled'::text as expected,
         case when to_regclass('public.' || r.table_name) is null then 'missing'
              else 'exists' end as actual,
         case when to_regclass('public.' || r.table_name) is null then 'FAIL'
              else 'PASS' end as status
  from required_tables r

  union all

  select 'column', r.table_name || '.' || r.column_name,
         'column exists',
         case when exists (
           select 1 from information_schema.columns c
           where c.table_schema='public' and c.table_name=r.table_name
             and c.column_name=r.column_name
         ) then 'exists' else 'missing' end,
         case when exists (
           select 1 from information_schema.columns c
           where c.table_schema='public' and c.table_name=r.table_name
             and c.column_name=r.column_name
         ) then 'PASS' else 'FAIL' end
  from required_columns r

  union all

  select 'rls', r.table_name,
         'RLS enabled',
         case when c.oid is null then 'table missing'
              else 'enabled=' || c.relrowsecurity::text || '; forced=' || c.relforcerowsecurity::text end,
         case when c.oid is not null and c.relrowsecurity then 'PASS' else 'FAIL' end
  from required_tables r
  left join pg_class c on c.oid=to_regclass('public.' || r.table_name)

  union all

  select 'policy', r.table_name || '.' || r.policy_name,
         'policy exists; command=' || r.expected_cmd || '; role={authenticated}',
         case when p.policyname is null then 'missing'
              else 'cmd=' || p.cmd::text || '; roles=' || p.roles::text ||
                   '; using=' || coalesce(p.qual,'-') || '; check=' || coalesce(p.with_check,'-') end,
         case when p.policyname is null then 'FAIL'
              when p.cmd::text=r.expected_cmd and p.roles::text='{authenticated}' then 'PASS'
              else 'REVIEW' end
  from required_policies r
  left join pg_policies p on p.schemaname='public'
    and p.tablename=r.table_name and p.policyname=r.policy_name

  union all

  select 'rpc', r.identity_signature,
         'exists; SECURITY DEFINER; search_path=pg_catalog,public; authenticated execute=' || r.auth_expected::text || '; anon execute=' || r.anon_expected::text,
         case when p.oid is null then 'missing'
              else 'security_definer=' || p.prosecdef::text ||
                   '; config=' || coalesce(array_to_string(p.proconfig,','),'-') ||
                   '; authenticated_execute=' || has_function_privilege('authenticated', r.identity_signature, 'EXECUTE')::text ||
                   '; anon_execute=' || has_function_privilege('anon', r.identity_signature, 'EXECUTE')::text end,
         case when p.oid is null then 'FAIL'
              when p.prosecdef
                and (array_to_string(p.proconfig,',') like '%search_path=pg_catalog,public%'
                     or array_to_string(p.proconfig,',') like '%search_path=pg_catalog, public%')
                and has_function_privilege('authenticated', r.identity_signature, 'EXECUTE')=r.auth_expected
                and has_function_privilege('anon', r.identity_signature, 'EXECUTE')=r.anon_expected
                then 'PASS'
              else 'REVIEW' end
  from required_rpcs r
  left join pg_proc p on p.oid=to_regprocedure(r.identity_signature)

  union all

  select 'trigger', r.table_name || '.' || r.trigger_name,
         'enabled trigger exists',
         case when t.oid is null then 'missing'
              else 'enabled=' || t.tgenabled::text || '; ' || pg_get_triggerdef(t.oid,true) end,
         case when t.oid is not null and t.tgenabled='O' then 'PASS' else 'FAIL' end
  from required_triggers r
  left join pg_trigger t on t.tgrelid=to_regclass('public.' || r.table_name)
    and t.tgname=r.trigger_name and not t.tgisinternal

  union all

  select 'constraint', r.rule_name,
         r.expected,
         coalesce(string_agg(pg_get_constraintdef(c.oid,true), ' | '), 'missing'),
         case when count(c.oid)>0 then 'PASS' else 'FAIL' end
  from constraint_rules r
  left join pg_constraint c on c.connamespace='public'::regnamespace
    and c.conrelid=to_regclass('public.' || r.table_name)
    and c.contype='f'
    and lower(pg_get_constraintdef(c.oid,true)) like '%' || lower(r.definition_fragment) || '%'
  group by r.rule_name, r.expected

  union all

  select 'privilege', r.role_name || ' ' || r.privilege_name || ' on ' || r.table_name,
         case when r.should_be_granted then 'granted' else 'revoked' end,
         case when to_regclass('public.' || r.table_name) is null then 'table missing'
              when case r.role_name
                when 'anon' then has_table_privilege('anon','public.' || r.table_name,r.privilege_name)
                when 'authenticated' then has_table_privilege('authenticated','public.' || r.table_name,r.privilege_name)
                when 'service_role' then has_table_privilege('service_role','public.' || r.table_name,r.privilege_name)
              end then 'granted' else 'revoked' end,
         case when to_regclass('public.' || r.table_name) is null then 'FAIL'
              when (case r.role_name
                when 'anon' then has_table_privilege('anon','public.' || r.table_name,r.privilege_name)
                when 'authenticated' then has_table_privilege('authenticated','public.' || r.table_name,r.privilege_name)
                when 'service_role' then has_table_privilege('service_role','public.' || r.table_name,r.privilege_name)
              end)=r.should_be_granted then 'PASS' else 'FAIL' end
  from required_privileges r

  union all

  select 'index', r.table_name || '.' || r.index_name,
         'index exists', coalesce(i.indexdef,'missing'),
         case when i.indexname is null then 'FAIL' else 'PASS' end
  from required_indexes r
  left join pg_indexes i on i.schemaname='public'
    and i.tablename=r.table_name and i.indexname=r.index_name

  union all

  select 'realtime', r.table_name,
         'member of supabase_realtime',
         case when p.tablename is null then 'missing' else 'member' end,
         case when p.tablename is null then 'FAIL' else 'PASS' end
  from required_realtime r
  left join pg_publication_tables p on p.pubname='supabase_realtime'
    and p.schemaname='public' and p.tablename=r.table_name

  union all

  select 'records', r.table_name,
         'owner-known records remain intact; compare privately',
         case when s.relname is null then 'table missing'
              else 'approximate_row_count=' || s.n_live_tup::text ||
                   '; last_analyze=' || coalesce(s.last_analyze::text,'-') end,
         case when s.relname is null then 'FAIL' else 'REVIEW' end
  from required_tables r
  left join pg_stat_user_tables s on s.schemaname='public' and s.relname=r.table_name
)
select category, object_name, expected, actual, status
from checks
order by case status when 'FAIL' then 1 when 'REVIEW' then 2 else 3 end,
         category, object_name;
