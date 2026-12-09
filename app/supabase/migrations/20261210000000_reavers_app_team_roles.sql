-- Reavers app: team roles from BuhurtOS (custom roles, extra executive roles) and who manages Page access.
--
-- Needs BuhurtOS migration 20261221000400_team_roles_custom.sql (team_custom_roles and private.can_manage_team_roles,
-- private.team_custom_page_level, private.team_custom_is_executive). Apply after it, on the home server, like every
-- Reavers app migration.
--
-- 1. Who manages Page access and roles: the team's President, Secretary and Treasurer (and the BuhurtOS owner), the same rule
--    BuhurtOS uses for team roles. Before: only the President and Treasurer (treasury). Editing a money page can still only
--    be given by the President or Treasurer.
-- 2. A holder of an extra executive role (e.g. a Media Manager on a team with more than three executives) is an executive here:
--    views money, uses the other staff pages. Officers (Secretary Assistant, Women's Captain) stay officers.
-- 3. Custom roles add up with the tier default on each page: a member with "Armory Crew" (Armory: use) gets the Armory.
--    A per-person override on Page access still wins over both, and treasury still always has every page.
-- Nothing is dropped; the helpers keep their names so every existing policy follows the new rules.

-- ---------------------------------------------------------------- 1. who manages access
create or replace function private.reavers_app_can_manage_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and private.can_manage_team_roles(private.reavers_app_team())
$$;
grant execute on function private.reavers_app_can_manage_access() to authenticated;

create or replace function public.reavers_app_can_manage_access() returns boolean
language sql stable security definer set search_path = '' as $$ select private.reavers_app_can_manage_access() $$;
revoke all on function public.reavers_app_can_manage_access() from public, anon;
grant execute on function public.reavers_app_can_manage_access() to authenticated;

-- The Reavers' BuhurtOS team id, for the Team roles screen (it calls BuhurtOS's team role functions with it).
create or replace function public.reavers_app_team_id() returns uuid
language sql stable security definer set search_path = '' as $$ select private.reavers_app_team() $$;
revoke all on function public.reavers_app_team_id() from public, anon;
grant execute on function public.reavers_app_team_id() to authenticated;

drop policy "read own page access or admin" on public.reavers_app_page_access;
drop policy "admin sets page access" on public.reavers_app_page_access;
create policy "read own page access or manager" on public.reavers_app_page_access for select to authenticated
  using (user_id = (select auth.uid()) or (select private.reavers_app_can_manage_access()));
-- Editing money can only be given by treasury.
create policy "managers insert page access" on public.reavers_app_page_access for insert to authenticated
  with check ((select private.reavers_app_can_manage_access())
              and ((select private.reavers_app_is_finance())
                   or not (access = 'edit' and page in ('ledger', 'budget', 'sales', 'dues', 'tournaments'))));
create policy "managers update page access" on public.reavers_app_page_access for update to authenticated
  using ((select private.reavers_app_can_manage_access()))
  with check ((select private.reavers_app_can_manage_access())
              and ((select private.reavers_app_is_finance())
                   or not (access = 'edit' and page in ('ledger', 'budget', 'sales', 'dues', 'tournaments'))));
create policy "managers delete page access" on public.reavers_app_page_access for delete to authenticated
  using ((select private.reavers_app_can_manage_access()));

-- ---------------------------------------------------------------- 2. extra executive roles
create or replace function private.reavers_app_is_exec() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.reavers_app_is_finance()
    or private.reavers_app_has_office(array['president', 'secretary', 'treasurer'])
    or private.team_custom_is_executive(private.reavers_app_team(), (select auth.uid()))
$$;

-- ---------------------------------------------------------------- 3. custom roles in page access
create or replace function private.reavers_app_page_level(p_page text) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when (select auth.uid()) is null then 0
    when private.reavers_app_is_finance() then 2
    when not private.reavers_app_is_member() then 0
    else coalesce(
      (select case a.access when 'edit' then 2 when 'view' then 1 else 0 end
         from public.reavers_app_page_access a where a.user_id = (select auth.uid()) and a.page = p_page),
      -- greatest() ignores null: no custom role on this page means the tier default alone.
      greatest(
        private.team_custom_page_level(private.reavers_app_team(), (select auth.uid()), p_page),
        case when private.reavers_app_is_exec() then
               case when p_page in ('ledger', 'budget', 'sales', 'dues', 'tournaments') then 1 else 2 end
             when private.reavers_app_is_officer() then
               case when p_page in ('attendance', 'gear', 'social', 'calendar', 'practices', 'site') then 2 else 0 end
             else 0 end))
  end
$$;

-- ---------------------------------------------------------------- Page access lists people for every manager
create or replace function public.reavers_app_access_people()
returns table (user_id uuid, name text, role text)
language plpgsql stable security definer set search_path = '' as $$
declare
  t uuid := private.reavers_app_team();
begin
  if not private.reavers_app_can_manage_access() then
    raise exception 'Only the President, Secretary or Treasurer can manage page access' using errcode = '42501';
  end if;
  return query
  with ids as (
    select r.user_id from public.team_roles r where r.team_id = t
    union select fa.user_id from public.fighter_accounts fa
      join public.team_memberships m on m.fighter_id = fa.fighter_id and m.team_id = t and (m.to_date is null or m.to_date >= current_date)
    union select fa.user_id from public.fighter_accounts fa join public.fighters f on f.id = fa.fighter_id where f.team_id = t
    union select o.user_id from public.team_officers o where o.team_id = t
      and (o.started_on is null or o.started_on <= current_date) and (o.ended_on is null or o.ended_on > current_date)
    union select cm.user_id from public.team_custom_role_members cm where cm.team_id = t
  ),
  offices as (
    select o.user_id, lower(o.office) as office from public.team_officers o where o.team_id = t
      and (o.started_on is null or o.started_on <= current_date) and (o.ended_on is null or o.ended_on > current_date)
  )
  select ids.user_id,
    coalesce(
      nullif(trim((select p.display_name from public.profiles p where p.id = ids.user_id)), ''),
      (select f.display_name from public.fighter_accounts fa join public.fighters f on f.id = fa.fighter_id
         where fa.user_id = ids.user_id order by (f.team_id = t) desc nulls last limit 1),
      'Member ' || left(ids.user_id::text, 8)) as name,
    case
      when exists (select 1 from offices o where o.user_id = ids.user_id and o.office in ('president', 'treasurer')) then 'finance'
      when exists (select 1 from offices o where o.user_id = ids.user_id and o.office = 'secretary')
        or private.team_custom_is_executive(t, ids.user_id) then 'exec'
      when exists (select 1 from offices o where o.user_id = ids.user_id)
        or exists (select 1 from public.team_roles r where r.team_id = t and r.user_id = ids.user_id and r.role = 'captain')
        then 'officer'
      when coalesce((
        select min(p.started_on) > (current_date - interval '3 months')::date
        from public.reavers_app_people p
        where p.status <> 'removed' and p.started_on is not null
          and (p.user_id = ids.user_id
               or p.membership_id in (select m.id from public.club_memberships m where m.user_id = ids.user_id))
      ), false) then 'probation'
      else 'member' end as role
  from ids
  where ids.user_id is not null and not private.is_super_admin_account(ids.user_id)
  order by 2;
end $$;
