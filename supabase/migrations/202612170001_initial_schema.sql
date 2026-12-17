-- ShareVault Initial Database Schema
-- Extensions
create extension if not exists "pgcrypto";

-- Helper: updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Profiles (extends auth.users)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  avatar_url text,
  default_view text not null default 'list' check (default_view in ('list', 'grid')),
  notify_on_share boolean not null default true,
  notify_on_permission_change boolean not null default true,
  storage_quota_bytes bigint not null default 104857600 check (storage_quota_bytes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create index idx_profiles_email on public.profiles (lower(email));

-- Auto-create profile when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    v_display_name,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = coalesce(nullif(public.profiles.display_name, ''), excluded.display_name),
        updated_at = now();

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Folders (personal hierarchy, no folder-level sharing)
create table public.folders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.folders(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 255),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint chk_folder_not_self_parent check (parent_id is distinct from id)
);

create trigger trg_folders_updated_at
  before update on public.folders
  for each row execute function public.set_updated_at();

create index idx_folders_owner_parent on public.folders (owner_id, parent_id) where deleted_at is null;
create index idx_folders_deleted_at on public.folders (owner_id, deleted_at) where deleted_at is not null;

-- Prevent cross-owner parent folder and circular folder hierarchy
create or replace function public.validate_folder_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_owner uuid;
  v_cursor uuid;
  v_depth integer := 0;
begin
  if new.parent_id is null then
    return new;
  end if;

  select owner_id into v_parent_owner
  from public.folders
  where id = new.parent_id;

  if v_parent_owner is null then
    raise exception 'Parent folder does not exist';
  end if;

  if v_parent_owner <> new.owner_id then
    raise exception 'Parent folder must belong to the same owner';
  end if;

  v_cursor := new.parent_id;
  while v_cursor is not null loop
    if v_cursor = new.id then
      raise exception 'Circular folder hierarchy is not allowed';
    end if;
    v_depth := v_depth + 1;
    if v_depth > 50 then
      raise exception 'Maximum folder nesting depth exceeded';
    end if;
    select parent_id into v_cursor from public.folders where id = v_cursor;
  end loop;

  return new;
end;
$$;

create trigger trg_validate_folder_hierarchy
  before insert or update of parent_id, owner_id on public.folders
  for each row execute function public.validate_folder_hierarchy();

-- 3. Files
create table public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_files_updated_at
  before update on public.files
  for each row execute function public.set_updated_at();

create index idx_files_owner_folder on public.files (owner_id, folder_id) where deleted_at is null;
create index idx_files_owner_deleted on public.files (owner_id, deleted_at) where deleted_at is not null;
create index idx_files_updated_at on public.files (updated_at desc);
create index idx_files_name on public.files (lower(name));

-- Prevent assigning a file to another user's folder
create or replace function public.validate_file_folder_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_folder_owner uuid;
begin
  if new.folder_id is null then
    return new;
  end if;

  select owner_id into v_folder_owner
  from public.folders
  where id = new.folder_id and deleted_at is null;

  if v_folder_owner is null then
    raise exception 'Target folder does not exist or is in trash';
  end if;

  if v_folder_owner <> new.owner_id then
    raise exception 'Cannot place file in another user''s folder';
  end if;

  return new;
end;
$$;

create trigger trg_validate_file_folder_owner
  before insert or update of folder_id, owner_id on public.files
  for each row execute function public.validate_file_folder_owner();

-- 4. File Versions
create table public.file_versions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.files(id) on delete cascade,
  storage_path text not null unique,
  version_number integer not null check (version_number >= 1),
  size_bytes bigint not null check (size_bytes >= 0),
  mime_type text not null,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (file_id, version_number)
);

create index idx_file_versions_file_id on public.file_versions (file_id, version_number desc);

alter table public.files
  add constraint fk_files_current_version
  foreign key (current_version_id)
  references public.file_versions(id)
  on delete set null;

-- 5. File Permissions (Viewer / Editor)
create table public.file_permissions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.files(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  granted_by uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (file_id, recipient_id)
);

create trigger trg_file_permissions_updated_at
  before update on public.file_permissions
  for each row execute function public.set_updated_at();

create index idx_file_permissions_file_id on public.file_permissions (file_id);
create index idx_file_permissions_recipient_id on public.file_permissions (recipient_id);

-- Prevent owner from being added as recipient
create or replace function public.validate_permission_recipient()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
begin
  select owner_id into v_owner_id
  from public.files
  where id = new.file_id;

  if v_owner_id is null then
    raise exception 'File does not exist';
  end if;

  if new.recipient_id = v_owner_id then
    raise exception 'File owner already has full ownership access';
  end if;

  return new;
end;
$$;

create trigger trg_validate_permission_recipient
  before insert or update on public.file_permissions
  for each row execute function public.validate_permission_recipient();

-- 6. Share Links (Public links — store ONLY token_hash)
create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.files(id) on delete cascade,
  token_hash text not null unique,
  created_by uuid not null references public.profiles(id) on delete cascade,
  is_active boolean not null default true,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_share_links_file_id on public.share_links (file_id);
create index idx_share_links_token_hash on public.share_links (token_hash) where is_active = true;

-- 7. Starred Files
create table public.starred_files (
  user_id uuid not null references public.profiles(id) on delete cascade,
  file_id uuid not null references public.files(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, file_id)
);

create index idx_starred_files_user_id on public.starred_files (user_id, created_at desc);

-- 8. Recent Files
create table public.recent_files (
  user_id uuid not null references public.profiles(id) on delete cascade,
  file_id uuid not null references public.files(id) on delete cascade,
  last_accessed_at timestamptz not null default now(),
  primary key (user_id, file_id)
);

create index idx_recent_files_user_accessed on public.recent_files (user_id, last_accessed_at desc);

-- 9. Activity Logs
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  file_id uuid references public.files(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in (
    'file_uploaded',
    'file_renamed',
    'file_updated',
    'file_shared',
    'permission_changed',
    'access_revoked',
    'public_link_created',
    'public_link_disabled',
    'file_downloaded',
    'file_restored',
    'file_deleted',
    'file_trashed'
  )),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_activity_logs_file_id on public.activity_logs (file_id, created_at desc);
create index idx_activity_logs_actor_id on public.activity_logs (actor_id, created_at desc);
create index idx_activity_logs_created_at on public.activity_logs (created_at desc);

-- 10. Notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('file_shared', 'permission_changed', 'access_revoked')),
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_notifications_user_unread on public.notifications (user_id, is_read, created_at desc);

-- 11. Rate Limit Buckets (server-managed)
create table public.rate_limit_buckets (
  key text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now()
);
