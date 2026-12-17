-- Audit log trigger for file renames (enforced server-side)
create or replace function public.log_file_rename()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.name is distinct from old.name then
    insert into public.activity_logs (file_id, actor_id, action, metadata)
    values (
      new.id,
      auth.uid(),
      'file_renamed',
      jsonb_build_object('file_name', new.name, 'previous_name', old.name)
    );
  end if;
  return new;
end;
$$;

create trigger trg_log_file_rename
  after update of name on public.files
  for each row execute function public.log_file_rename();
