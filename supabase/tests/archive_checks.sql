-- Weigh In — checks for personal archiving. Run as postgres; it ROLLS BACK.

begin;

create function pg_temp.act_as(p_auth uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_auth, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.act_as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a3', 'ana.arch@example.com'),
  ('00000000-0000-0000-0000-0000000000b3', 'ben.arch@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'cai.arch@example.com');

do $$ begin perform pg_temp.act_as('00000000-0000-0000-0000-0000000000a3'); end $$;
create temp table t_p on commit drop as
  select * from public.create_project('Arch', 'pw-arch', '[{"name":"Research","colour":"#5FB3A8"}]'::jsonb);
do $$ begin perform pg_temp.act_as_admin(); end $$;
grant select on t_p to authenticated;
do $$ begin perform pg_temp.act_as('00000000-0000-0000-0000-0000000000b3'); perform public.join_project((select invite_code from t_p), 'pw-arch'); end $$;

-- Archiving is personal: only my own row changes.
do $$
declare pid int := (select project_id from t_p);
begin
  perform pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
  perform public.set_archived(pid, true);
  if (select count(*) from public.members where project_id = pid and archived_at is not null) <> 1 then
    raise exception 'FAIL archive should mark exactly my membership';
  end if;
  if (select archived_at from public.members where project_id = pid and user_id = private.app_user_id()) is null then
    raise exception 'FAIL my membership should be archived';
  end if;
  raise notice 'PASS archive marks only my membership';

  perform public.set_archived(pid, false);
  if exists (select 1 from public.members where project_id = pid and archived_at is not null) then
    raise exception 'FAIL un-archive should clear it';
  end if;
  raise notice 'PASS un-archive clears it';
end $$;

-- Nobody can archive someone else's membership directly, and non-members can't call it.
do $$
declare pid int := (select project_id from t_p);
begin
  perform pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
  begin
    update public.members set archived_at = now() where project_id = pid;
    raise exception 'FAIL direct update should be denied';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS direct updates to members are denied';

  perform pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
  begin
    perform public.set_archived(pid, true);
    raise exception 'FAIL non-member archived a project';
  exception when sqlstate '42501' then null;
  end;
  raise notice 'PASS non-members cannot archive';
end $$;

rollback;
