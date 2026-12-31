# Milestone 2 SQL application procedure

Remote SQL has **not** been executed by Codex.

## Owner approval checkpoint

1. Review [`20261218220000_milestone_2_core.sql`](./migrations/20261218220000_milestone_2_core.sql).
2. Confirm the Supabase project is the intended free project and that no existing Aevyra tables need preservation beyond this additive migration.
3. Approve application of the migration in the Supabase SQL Editor.
4. Execute the migration file once, in full, from top to bottom. Do not run `drop`, `truncate`, `reset`, or service-role commands. Codex must stop here; the owner applies the SQL.

## Safe verification queries

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'profiles', 'trips', 'trip_days', 'trip_activities', 'trip_members',
    'trip_invitations', 'saved_destinations', 'expenses', 'expense_splits',
    'trip_budgets', 'trip_polls', 'trip_poll_options', 'trip_poll_votes',
    'trip_suggestions', 'trip_history', 'journey_sessions', 'memories',
    'guest_migrations', 'trip_public_shares', 'trip_settlements'
  )
order by table_name;

select schemaname, tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in (
    'profiles', 'trips', 'trip_days', 'trip_activities', 'trip_members',
    'trip_invitations', 'saved_destinations', 'expenses', 'expense_splits',
    'trip_budgets', 'trip_polls', 'trip_poll_options', 'trip_poll_votes',
    'trip_suggestions', 'trip_history', 'journey_sessions', 'memories',
    'guest_migrations', 'trip_public_shares', 'trip_settlements'
  )
order by tablename;

select pubname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
order by tablename;
```

Expected results: every listed application table exists and `rowsecurity` is true for every listed table, including `profiles`, `saved_destinations`, `guest_migrations`, and `trip_public_shares`; all collaboration tables needed by the client are in `supabase_realtime`. Do not insert test data through the SQL Editor.

## Remote authorization test procedure (after owner applies SQL)

Use two isolated, confirmed email accounts (Owner A and Member B) through the normal application. Do not use the SQL Editor or service-role credentials.

1. Owner A creates Trip A and invites Member B. Confirm B can read Trip A only after atomic invitation acceptance; revoke a second pending invitation and confirm its token cannot be accepted.
2. Owner A creates Trip B. As B, confirm Trip B, its members, expenses, memories, polls, options, votes, suggestions, history, journey sessions, and budgets are not readable or writable.
3. As B, attempt a standalone memory read using the app client and confirm only B-owned standalone memories are returned. Attempt a cross-trip uploader/member or day/activity reference and confirm the database rejects it.
4. As B, cast one vote in an open Trip A poll; confirm a closed poll and a removed member are rejected. For a single-choice poll, changing the vote must leave exactly one option selected.
5. Confirm direct owner-membership insertion/update/delete is rejected, the canonical owner remains aligned with `trips.owner_id`, and removed member identities remain visible in historical payer/split records.
6. Create/edit/delete an expense through the application and confirm exact paise split reconciliation, payer identity preservation, and settlement data remain after refresh. Submit a stale revision and confirm it is rejected rather than overwriting newer data.
7. Owner A publishes and revokes a preview. The public projection must exclude emails, private expenses, GPS fields, invitation/token data, and other sensitive metadata; a private trip must not be visible anonymously.

Record these as **remote authorization tests**, separately from the local automated test count. A passing `npm.cmd test` does not prove RLS or Postgres behavior.

## Dashboard configuration still required

- Authentication → Providers → Email: enabled, email confirmation remains enabled.
- Authentication → URL Configuration: add the deployed origin and `/auth/callback` redirect URL; add `/reset-password` if the dashboard requires an explicit recovery URL.
- Google provider: leave disabled until the owner supplies the Google OAuth client configuration and confirms the redirect URI.
- SMTP: leave the default provider limits documented; verify delivery only with authorized test recipients.
