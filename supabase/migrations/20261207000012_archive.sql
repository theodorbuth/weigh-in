-- Weigh In — archive a project (decided 12/7): archiving is PERSONAL. It only hides the project from your own
-- Home grid (it moves to "Archived"); teammates are unaffected and the project keeps working (check-ins, cron…).

alter table public.members add column archived_at timestamptz;

-- members stays read-only for the API; this function changes only the caller's own row.
create function public.set_archived(p_project_id int, p_archived boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.members
     set archived_at = case when p_archived then coalesce(archived_at, now()) else null end
   where project_id = p_project_id and user_id = private.app_user_id();
  if not found then
    raise exception 'Project not found' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.set_archived(int, boolean) from public, anon;
grant execute on function public.set_archived(int, boolean) to authenticated;
