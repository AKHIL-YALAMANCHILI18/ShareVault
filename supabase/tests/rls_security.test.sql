-- ShareVault RLS & Authorization Verification Suite
-- Run against a local or staging Supabase PostgreSQL instance via psql:
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql

begin;

-- Create 3 test auth users
insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.sharevault.local', 'hash', now(), '{"display_name":"Owner User"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'viewer@test.sharevault.local', 'hash', now(), '{"display_name":"Viewer User"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'editor@test.sharevault.local', 'hash', now(), '{"display_name":"Editor User"}', 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', 'outsider@test.sharevault.local', 'hash', now(), '{"display_name":"Outsider User"}', 'authenticated', 'authenticated')
on conflict (id) do nothing;

-- Seed a file owned by Owner
insert into public.files (id, owner_id, name, mime_type, size_bytes)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Quarterly-Report.txt', 'text/plain', 512);

insert into public.file_versions (id, file_id, storage_path, version_number, size_bytes, mime_type, uploaded_by)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 1, 512, 'text/plain', '11111111-1111-1111-1111-111111111111');

update public.files set current_version_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- Share with Viewer and Editor
insert into public.file_permissions (file_id, recipient_id, granted_by, role)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'viewer'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'editor');

-- Test 1: Outsider cannot read file metadata
set local role authenticated;
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
do $$
begin
  if exists (select 1 from public.files where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') then
    raise exception 'FAIL: Outsider was able to read private file';
  end if;
end $$;

-- Test 2: Viewer can read file, but cannot update or delete
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
do $$
declare
  v_count int;
begin
  select count(*) into v_count from public.files where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 1 then
    raise exception 'FAIL: Viewer could not read shared file';
  end if;

  update public.files set name = 'Hacked.txt' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL: Viewer was able to rename file';
  end if;

  delete from public.files where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL: Viewer was able to delete file';
  end if;
end $$;

-- Test 3: Viewer cannot escalate their own permission
do $$
declare
  v_count int;
begin
  update public.file_permissions set role = 'editor'
  where file_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    and recipient_id = '22222222-2222-2222-2222-222222222222';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL: Viewer escalated own permission';
  end if;
end $$;

-- Test 4: Editor can rename file, but cannot change ownership, delete, or grant permissions
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
do $$
declare
  v_count int;
  v_failed boolean := false;
begin
  update public.files set name = 'Quarterly-Report-v2.txt' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  get diagnostics v_count = row_count;
  if v_count <> 1 then
    raise exception 'FAIL: Editor could not rename shared file';
  end if;

  begin
    update public.files set owner_id = '33333333-3333-3333-3333-333333333333' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: Editor was able to change ownership';
  end if;

  delete from public.files where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL: Editor was able to delete another user file';
  end if;
end $$;

-- Test 5: Trashed file is hidden from recipients
reset role;
update public.files set deleted_at = now() where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
do $$
begin
  if exists (select 1 from public.files where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') then
    raise exception 'FAIL: Viewer could still see trashed file';
  end if;
end $$;

rollback;
