do $$ begin if not exists (select from pg_roles where rolname=$q$anon$q$) then create role anon nologin; create role authenticated nologin; end if; if not exists (select from pg_roles where rolname=$q$service_role$q$) then create role service_role nologin bypassrls; end if; end $$;
create schema auth; create schema private; create schema storage;
create table auth.users(id uuid primary key);
create table auth.identities(id uuid default gen_random_uuid(), user_id uuid, provider text, provider_id text);
create table public.club_memberships(id uuid primary key, user_id uuid);
create table public.fighter_accounts(fighter_id uuid, user_id uuid);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id text primary key default gen_random_uuid()::text, bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
create table public.teams(id uuid primary key, slug text);
create table public.team_officers(id uuid default gen_random_uuid(), team_id uuid, user_id uuid, office text, started_on date, ended_on date);
create table public.team_memberships_stub(team_id uuid, user_id uuid);
create table public.captains_stub(team_id uuid, user_id uuid);
create function private.is_owner() returns boolean language sql stable security definer as $$ select false $$;
create function private.is_team_captain(p uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from public.captains_stub where team_id=p and user_id=auth.uid()) $$;
create function private.is_team_member(p uuid, u uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from public.team_memberships_stub where team_id=p and user_id=u) $$;
grant usage on schema auth, private, storage to authenticated, anon;
grant execute on all functions in schema auth to authenticated, anon;
insert into public.teams values ('a87fcf7c-c3a3-4fb6-b373-9c0b61676d68','red-deer-reavers');
-- users: 1 treasurer, 2 president, 3 secretary, 4 member, 5 outsider
insert into auth.users select ('00000000-0000-0000-0000-00000000000'||i)::uuid from generate_series(1,5) i;
insert into public.team_officers(team_id,user_id,office) values
 ('a87fcf7c-c3a3-4fb6-b373-9c0b61676d68','00000000-0000-0000-0000-000000000001','treasurer'),
 ('a87fcf7c-c3a3-4fb6-b373-9c0b61676d68','00000000-0000-0000-0000-000000000002','president'),
 ('a87fcf7c-c3a3-4fb6-b373-9c0b61676d68','00000000-0000-0000-0000-000000000003','secretary');
insert into public.team_memberships_stub values ('a87fcf7c-c3a3-4fb6-b373-9c0b61676d68','00000000-0000-0000-0000-000000000004');
-- BuhurtOS tables the page access people list reads (empty unless a test fills them)
create table public.team_roles(team_id uuid, user_id uuid, role text, title text);
create table public.team_memberships(id uuid default gen_random_uuid(), fighter_id uuid, team_id uuid, to_date date);
create table public.fighters(id uuid primary key, display_name text, team_id uuid);
create table public.profiles(id uuid primary key, display_name text);
-- BuhurtOS pieces the reminders read: club membership details, account emails, the website's practices and calendar
alter table public.club_memberships add column team_id uuid, add column membership_year int, add column status text, add column full_name text;
alter table auth.users add column email text;
create table private.reavers_practices(id uuid primary key default gen_random_uuid(), weekday smallint, label text, start_time time, end_time time, venue text, fee text, active boolean default true, sort_order int default 0);
create table private.reavers_events(id uuid primary key default gen_random_uuid(), title text, event_type text, event_date date, start_time time, end_time time, location text, details text, href text, is_public boolean default true);
-- BuhurtOS team roles (20261221000400_team_roles_custom.sql), simplified: President/Secretary/Treasurer manage, custom roles add up.
create table public.team_custom_roles(id uuid primary key default gen_random_uuid(), team_id uuid, name text, is_executive boolean default false);
create table public.team_custom_role_permissions(role_id uuid, team_id uuid, page text, level text);
create table public.team_custom_role_members(role_id uuid, team_id uuid, user_id uuid);
create function private.is_super_admin_account(u uuid) returns boolean language sql stable security definer as $$ select false $$;
create function private.can_manage_team_roles(p uuid) returns boolean language sql stable security definer as $$
  select exists(select 1 from public.team_officers where team_id=p and user_id=auth.uid() and office in ('president','secretary','treasurer') and ended_on is null) $$;
create function private.team_custom_page_level(p uuid, u uuid, pg text) returns int language sql stable security definer as $$
  select max(case x.level when 'edit' then 2 when 'view' then 1 else 0 end) from public.team_custom_role_members m
  join public.team_custom_role_permissions x on x.role_id=m.role_id and x.page=pg where m.team_id=p and m.user_id=u $$;
create function private.team_custom_is_executive(p uuid, u uuid) returns boolean language sql stable security definer as $$
  select exists(select 1 from public.team_custom_role_members m join public.team_custom_roles r on r.id=m.role_id where m.team_id=p and m.user_id=u and r.is_executive) $$;
grant execute on function private.can_manage_team_roles(uuid), private.team_custom_page_level(uuid,uuid,text), private.team_custom_is_executive(uuid,uuid) to authenticated;
