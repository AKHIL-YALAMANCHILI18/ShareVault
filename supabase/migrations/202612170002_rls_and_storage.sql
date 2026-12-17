-- ShareVault RLS Policies, Security Helpers, and Private Storage Bucket

-- ============================================================================
-- 1. SECURITY DEFINER HELPER FUNCTIONS (avoid RLS recursion)
-- ============================================================================

create or replace function public.is_file_owner(p_file_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.files f
    where f.id = p_file_id
      and f.owner_id = p_user_id
  );
$$;

create or replace function public.get_file_role(p_file_id uuid, p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_deleted_at timestamptz;
  v_role text;
begin
  if p_user_id is null or p_file_id is null then
    return null;
  end if;

  select owner_id, deleted_at
  into v_owner_id, v_deleted_at
  from public.files
  where id = p_file_id;

  if v_owner_id is null then
    return null;
  end if;

  if v_owner_id = p_user_id then
    return 'owner';
  end if;

  -- Recipients cannot access trashed files
  if v_deleted_at is not null then
    return null;
  end if;

  select fp.role
  into v_role
  from public.file_permissions fp
  where fp.file_id = p_file_id
    and fp.recipient_id = p_user_id;

  return v_role;
end;
$$;

create or replace function public.can_read_file(p_file_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.get_file_role(p_file_id, p_user_id) in ('owner', 'editor', 'viewer');
$$;

create or replace function public.can_edit_file(p_file_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.get_file_role(p_file_id, p_user_id) in ('owner', 'editor');
$$;

revoke all on function public.is_file_owner(uuid, uuid) from public;
revoke all on function public.get_file_role(uuid, uuid) from public;
revoke all on function public.can_read_file(uuid, uuid) from public;
revoke all on function public.can_edit_file(uuid, uuid) from public;

grant execute on function public.is_file_owner(uuid, uuid) to authenticated, service_role;
grant execute on function public.get_file_role(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_read_file(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_edit_file(uuid, uuid) to authenticated, service_role;

-- Safe profile lookup for files the user can access (never exposes full user directory)
create or replace function public.get_file_owner_summary(p_owner_id uuid, p_file_id uuid)
returns table (id uuid, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name, p.avatar_url
  from public.profiles p
  where p.id = p_owner_id
    and public.can_read_file(p_file_id, auth.uid());
$$;

revoke all on function public.get_file_owner_summary(uuid, uuid) from public;
grant execute on function public.get_file_owner_summary(uuid, uuid) to authenticated;

-- Calculate actual storage used by a user (active + trashed owned file versions)
create or replace function public.get_user_storage_used(p_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(fv.size_bytes), 0)::bigint
  from public.file_versions fv
  join public.files f on f.id = fv.file_id
  where f.owner_id = p_user_id
    and p_user_id = auth.uid();
$$;

revoke all on function public.get_user_storage_used(uuid) from public;
grant execute on function public.get_user_storage_used(uuid) to authenticated;

-- ============================================================================
-- 2. PREVENT PRIVILEGE / OWNERSHIP TAMPERING VIA TRIGGERS
-- ============================================================================

create or replace function public.protect_file_immutable_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('role', true) <> 'service_role' then
    if new.owner_id <> old.owner_id then
      raise exception 'File ownership cannot be changed';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_protect_file_immutable_fields
  before update on public.files
  for each row execute function public.protect_file_immutable_fields();

create or replace function public.protect_profile_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('role', true) <> 'service_role' then
    if new.storage_quota_bytes <> old.storage_quota_bytes then
      raise exception 'Storage quota cannot be modified by client';
    end if;
    if new.email <> old.email then
      raise exception 'Email cannot be modified directly on profile';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_protect_profile_quota
  before update on public.profiles
  for each row execute function public.protect_profile_quota();

-- ============================================================================
-- 3. ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.files enable row level security;
alter table public.file_versions enable row level security;
alter table public.file_permissions enable row level security;
alter table public.share_links enable row level security;
alter table public.starred_files enable row level security;
alter table public.recent_files enable row level security;
alter table public.activity_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.rate_limit_buckets enable row level security;

-- PROFILES
create policy "Users can view their own profile"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- FOLDERS (personal only)
create policy "Users can view their own folders"
  on public.folders for select
  to authenticated
  using (owner_id = auth.uid());

create policy "Users can create their own folders"
  on public.folders for insert
  to authenticated
  with check (owner_id = auth.uid());

create policy "Users can update their own folders"
  on public.folders for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "Users can delete their own folders"
  on public.folders for delete
  to authenticated
  using (owner_id = auth.uid());

-- FILES
create policy "Authorized users can view files"
  on public.files for select
  to authenticated
  using (public.can_read_file(id, auth.uid()));

create policy "Owners can insert files"
  on public.files for insert
  to authenticated
  with check (owner_id = auth.uid());

create policy "Owners and editors can update active files"
  on public.files for update
  to authenticated
  using (
    owner_id = auth.uid()
    or (deleted_at is null and public.can_edit_file(id, auth.uid()))
  )
  with check (
    owner_id = auth.uid()
    or (deleted_at is null and public.can_edit_file(id, auth.uid()))
  );

create policy "Only owners can delete files"
  on public.files for delete
  to authenticated
  using (owner_id = auth.uid());

-- FILE VERSIONS
create policy "Authorized users can view file versions"
  on public.file_versions for select
  to authenticated
  using (public.can_read_file(file_id, auth.uid()));

-- Writes to file_versions are performed via Edge Functions (service_role)
-- to guarantee storage object + metadata atomicity.

-- FILE PERMISSIONS
create policy "Owners and recipients can view relevant permissions"
  on public.file_permissions for select
  to authenticated
  using (
    public.is_file_owner(file_id, auth.uid())
    or (
      recipient_id = auth.uid()
      and exists (
        select 1 from public.files f
        where f.id = file_id and f.deleted_at is null
      )
    )
  );

create policy "Only owners can insert permissions"
  on public.file_permissions for insert
  to authenticated
  with check (
    public.is_file_owner(file_id, auth.uid())
    and granted_by = auth.uid()
  );

create policy "Only owners can update permissions"
  on public.file_permissions for update
  to authenticated
  using (public.is_file_owner(file_id, auth.uid()))
  with check (public.is_file_owner(file_id, auth.uid()));

create policy "Only owners can delete permissions"
  on public.file_permissions for delete
  to authenticated
  using (public.is_file_owner(file_id, auth.uid()));

-- SHARE LINKS (only owners can see/manage their file's share links)
create policy "Only owners can view share links"
  on public.share_links for select
  to authenticated
  using (public.is_file_owner(file_id, auth.uid()));

create policy "Only owners can insert share links"
  on public.share_links for insert
  to authenticated
  with check (
    public.is_file_owner(file_id, auth.uid())
    and created_by = auth.uid()
  );

create policy "Only owners can update share links"
  on public.share_links for update
  to authenticated
  using (public.is_file_owner(file_id, auth.uid()))
  with check (public.is_file_owner(file_id, auth.uid()));

create policy "Only owners can delete share links"
  on public.share_links for delete
  to authenticated
  using (public.is_file_owner(file_id, auth.uid()));

-- STARRED FILES
create policy "Users manage their own starred files"
  on public.starred_files for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_read_file(file_id, auth.uid()));

-- RECENT FILES
create policy "Users manage their own recent files"
  on public.recent_files for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_read_file(file_id, auth.uid()));

-- ACTIVITY LOGS (read-only for authorized users; writes via Edge Functions / service_role)
create policy "Authorized users can view file activity"
  on public.activity_logs for select
  to authenticated
  using (
    actor_id = auth.uid()
    or (file_id is not null and public.is_file_owner(file_id, auth.uid()))
  );

-- NOTIFICATIONS
create policy "Users can view their own notifications"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

create policy "Users can mark their own notifications as read"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- RATE LIMIT BUCKETS (no client access; service_role only)
-- (RLS enabled with no policies denies all anon/authenticated access)

-- ============================================================================
-- 4. PRIVATE STORAGE BUCKET
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('sharevault-files', 'sharevault-files', false, 10485760)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760;

-- No client policies on storage.objects for sharevault-files:
-- All uploads, previews, and downloads are mediated by Edge Functions using service_role
-- after strict authentication, authorization, and token verification.
