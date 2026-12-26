begin;

-- Reproducibility record for the manually approved Supabase correction.
-- Do not execute this migration automatically against an already-corrected project.
-- These grants are intentionally limited to the server-only service_role. Browser
-- roles remain revoked by 20261219163000_milestone_3_drive_storage.sql.
grant select, insert, update, delete on table
  public.drive_connections,
  public.drive_trip_folders,
  public.drive_media
to service_role;

commit;
