begin;

create table if not exists public.drive_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  google_email text,
  encrypted_refresh_token text not null check(length(encrypted_refresh_token) between 40 and 4096),
  encrypted_access_token text,
  access_token_expires_at timestamptz,
  root_folder_id text not null,
  root_folder_name text not null default 'Aevyra',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(length(root_folder_id) between 1 and 256),
  check(length(root_folder_name) between 1 and 120)
);

create table if not exists public.drive_trip_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_local_id text not null check(length(trip_local_id) between 1 and 120),
  trip_title text not null check(length(trip_title) between 1 and 120),
  folder_id text not null check(length(folder_id) between 1 and 256),
  created_at timestamptz not null default now(),
  unique(user_id, trip_local_id)
);

create table if not exists public.drive_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_local_id text check(trip_local_id is null or length(trip_local_id) between 1 and 120),
  memory_local_id text not null check(length(memory_local_id) between 1 and 120),
  drive_file_id text not null check(length(drive_file_id) between 1 and 256),
  file_name text not null check(length(file_name) between 1 and 180 and file_name !~ '[\x00-\x1F/\\]'),
  mime_type text not null check(mime_type in('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','video/webm','video/x-m4v')),
  byte_size bigint not null check(byte_size between 1 and 209715200),
  created_at timestamptz not null default now(),
  unique(user_id, memory_local_id)
);

-- These tables are server-only. Browser Supabase clients must not read or write
-- encrypted tokens or Drive file metadata. The backend uses a server-only
-- SUPABASE_SERVICE_ROLE_KEY only after validating the caller's Supabase JWT and
-- scoping every query to auth.userId; it does not accept client user_id values.
revoke all on public.drive_connections, public.drive_trip_folders, public.drive_media from public, anon, authenticated;

alter table public.drive_connections enable row level security;
alter table public.drive_trip_folders enable row level security;
alter table public.drive_media enable row level security;

commit;
