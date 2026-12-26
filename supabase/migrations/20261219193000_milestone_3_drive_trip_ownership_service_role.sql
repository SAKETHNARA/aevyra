begin;

-- Reviewed local migration for owner approval.
-- The Drive backend uses SUPABASE_SERVICE_ROLE_KEY only after validating the
-- caller's Supabase JWT. It needs SELECT on trips to validate the authenticated
-- user's owner_id/local_id pair before creating folders or uploading media.
-- Do not execute this migration automatically or from the browser.
grant select on table public.trips to service_role;

commit;
