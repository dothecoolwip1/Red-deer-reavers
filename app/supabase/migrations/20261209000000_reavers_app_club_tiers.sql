-- Reavers app: access tiers that follow the club's bylaws (Oct 2026 AGM amendments).
--
-- Before this, anyone with any officer title was "executive" (and so could read the money pages), and a BuhurtOS team
-- captain was a full admin. Now, from least to most:
--
--   probation  a member in their first 3 months (attendance roster "Started with the club" date). Home, Pay the club,
--              Waiver, Incidents and their fighter profile. Filing expense claims opens after the 3 months.
--   member     everything above plus expense claims (and their own dues and gear loans, as before).
--   officer    any other current office in BuhurtOS (Secretary Assistant, Men's/Women's Team Captain, ...) or a BuhurtOS
--              team captain. By default: Attendance, Armory, Social media, Calendar, Practices and the Site editor.
--              No money pages.
--   exec       the executive named in the bylaws: President, Secretary, Treasurer. Every staff page, money read-only.
--   finance    the admins: the Treasurer and the President (and the BuhurtOS owner). Edit money, approve claims,
--              manage Page access. A BuhurtOS team captain is no longer an admin by that alone.
--
-- Page access overrides still work the same way on top of these defaults.
-- Nothing is dropped; the helpers keep their names so every existing policy follows the new rules.

begin;

-- ---------------------------------------------------------------- the tiers

create or replace function private.reavers_app_is_finance() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    private.is_owner()
    or private.reavers_app_has_office(array['president', 'treasurer'])
  )
$$;

create or replace function private.reavers_app_is_exec() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.reavers_app_is_finance() or private.reavers_app_has_office(array['president', 'secretary', 'treasurer'])
$$;

create or replace function private.reavers_app_is_officer() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    private.reavers_app_is_exec()
    or private.reavers_app_has_office(null)
    or private.is_team_captain(private.reavers_app_team())
  )
$$;

create or replace function private.reavers_app_is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    private.reavers_app_is_officer()
    or private.is_team_member(private.reavers_app_team(), (select auth.uid()))
  )
$$;

-- First 3 months, counted from the earliest "Started with the club" date on the attendance roster for this account
-- (linked by account or by club membership). No roster row or no date means not on probation, so nobody already in
-- the club is caught by this. Officers are never on probation.
create or replace function private.reavers_app_on_probation() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and not private.reavers_app_is_officer()
    and coalesce((
      select min(p.started_on) > (current_date - interval '3 months')::date
      from public.reavers_app_people p
      where p.status <> 'removed' and p.started_on is not null
        and (p.user_id = (select auth.uid())
             or p.membership_id in (select m.id from public.club_memberships m where m.user_id = (select auth.uid())))
    ), false)
$$;

create or replace function private.reavers_app_is_full_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.reavers_app_is_member() and not private.reavers_app_on_probation()
$$;

grant execute on function private.reavers_app_is_officer(), private.reavers_app_on_probation(),
  private.reavers_app_is_full_member() to authenticated;

create or replace function public.reavers_app_my_role() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.reavers_app_is_finance() then 'finance'
    when private.reavers_app_is_exec() then 'exec'
    when private.reavers_app_is_officer() then 'officer'
    when private.reavers_app_on_probation() then 'probation'
    when private.reavers_app_is_member() then 'member'
    else 'none' end
$$;

-- ---------------------------------------------------------------- page defaults per tier

create or replace function private.reavers_app_page_level(p_page text) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when (select auth.uid()) is null then 0
    when private.reavers_app_is_finance() then 2
    when not private.reavers_app_is_member() then 0
    else coalesce(
      (select case a.access when 'edit' then 2 when 'view' then 1 else 0 end
         from public.reavers_app_page_access a where a.user_id = (select auth.uid()) and a.page = p_page),
      case when private.reavers_app_is_exec() then
             case when p_page in ('ledger', 'budget', 'sales', 'dues', 'tournaments') then 1 else 2 end
           when private.reavers_app_is_officer() then
             case when p_page in ('attendance', 'gear', 'social', 'calendar', 'practices', 'site') then 2 else 0 end
           else 0 end)
  end
$$;

-- The site editor's own tables (before page access existed) asked for the executive; officers get it by default now.
drop policy if exists "exec edits site content" on public.reavers_app_site_content;
drop policy if exists "exec updates site content" on public.reavers_app_site_content;
drop policy if exists "exec removes site content" on public.reavers_app_site_content;
drop policy if exists "exec reads site history" on public.reavers_app_site_content_history;
drop policy if exists "reavers site media exec upload" on storage.objects;

-- ---------------------------------------------------------------- probation: claims open after 3 months

drop policy "members file own claims" on public.reavers_app_reimbursements;
create policy "members file own claims" on public.reavers_app_reimbursements for insert to authenticated
  with check (submitted_by = (select auth.uid()) and status = 'submitted' and paid_transaction_id is null
              and (select private.reavers_app_is_full_member()));

drop policy "reavers receipts upload own folder" on storage.objects;
create policy "reavers receipts upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'reavers-app-receipts'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select private.reavers_app_is_full_member()));

-- ---------------------------------------------------------------- Page access lists the new tiers

create or replace function public.reavers_app_access_people()
returns table (user_id uuid, name text, role text)
language plpgsql stable security definer set search_path = '' as $$
declare
  t uuid := private.reavers_app_team();
begin
  if not private.reavers_app_is_finance() then raise exception 'Only treasury can manage page access'; end if;
  return query
  with ids as (
    select r.user_id from public.team_roles r where r.team_id = t
    union select fa.user_id from public.fighter_accounts fa
      join public.team_memberships m on m.fighter_id = fa.fighter_id and m.team_id = t and (m.to_date is null or m.to_date >= current_date)
    union select fa.user_id from public.fighter_accounts fa join public.fighters f on f.id = fa.fighter_id where f.team_id = t
    union select o.user_id from public.team_officers o where o.team_id = t
      and (o.started_on is null or o.started_on <= current_date) and (o.ended_on is null or o.ended_on > current_date)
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
      when exists (select 1 from offices o where o.user_id = ids.user_id and o.office = 'secretary') then 'exec'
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
  where ids.user_id is not null
  order by 2;
end $$;

commit;
