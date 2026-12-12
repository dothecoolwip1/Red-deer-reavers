-- The links page (reddeerreavers.com/links, the club's own "link in bio" page that the links QR code opens).
-- The Reavers app's Links page edits these rows; the public page reads the visible ones with the anon key and draws its
-- buttons from them. With no rows (or before this runs) the page shows the links built into links.html.
-- Who can change them follows the Site editor's access ('site'): the executive by default, or anyone an admin gives it to.
-- Apply after 20261209000000_reavers_app_club_tiers.sql.

begin;

create table public.reavers_app_site_links (
  id uuid primary key default gen_random_uuid(),
  -- top: the big buttons under the crest; follow: "Follow the Reavers"; contact: "Get in touch"
  section text not null default 'follow' check (section in ('top', 'follow', 'contact')),
  position int not null default 0,
  label text not null check (char_length(label) between 1 and 60),
  note text check (note is null or char_length(note) <= 120),
  -- web links, email links, or a page on the site ("events.html", "training.html#start"); never javascript:, data: etc.
  url text not null check (char_length(url) <= 2000 and (
    url ~* '^https?://[^\s]+$' or url ~* '^mailto:[^\s@]+@[^\s@]+$' or url ~ '^[a-z0-9-]+\.html(#[a-z0-9-]+)?$')),
  icon text not null default 'link' check (icon in (
    'instagram', 'facebook', 'tiktok', 'youtube', 'discord', 'swords', 'banner', 'heart', 'horn', 'shield', 'coin',
    'quill', 'keep', 'link', 'pin', 'clock', 'medal', 'scroll', 'helm', 'flame', 'frame')),
  -- plain: dark iron; ember: orange like Join; gilt: gold like Donate
  style text not null default 'plain' check (style in ('plain', 'ember', 'gilt')),
  visible boolean not null default true,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index reavers_app_site_links_order_idx on public.reavers_app_site_links (section, position);
create index reavers_app_site_links_updated_by_idx on public.reavers_app_site_links (updated_by);

create or replace function private.reavers_app_site_links_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;
create trigger reavers_app_site_links_touch before insert or update on public.reavers_app_site_links
  for each row execute function private.reavers_app_site_links_touch();

alter table public.reavers_app_site_links enable row level security;
create policy "anyone reads visible links" on public.reavers_app_site_links for select to anon, authenticated using (visible);
create policy "site page reads all links" on public.reavers_app_site_links for select to authenticated
  using ((select private.reavers_app_can_view('site')));
create policy "site page writes links" on public.reavers_app_site_links for all to authenticated
  using ((select private.reavers_app_can_edit('site'))) with check ((select private.reavers_app_can_edit('site')));
grant select on public.reavers_app_site_links to anon;
grant select, insert, update, delete on public.reavers_app_site_links to authenticated;

-- What links.html shows today, so the page looks the same until someone edits it.
insert into public.reavers_app_site_links (section, position, label, note, url, icon, style) values
  ('top', 1, 'Join a practice', 'New fighters welcome. Come watch or try it.', 'training.html#start', 'swords', 'ember'),
  ('top', 2, 'Upcoming events', 'Tournaments, demos and where to see us next.', 'events.html', 'banner', 'plain'),
  ('top', 3, 'Donate', 'Help keep the club in steel.', 'https://square.link/u/XXDDkFCX', 'heart', 'gilt'),
  ('follow', 1, 'Instagram', '@reddeerreavers', 'https://www.instagram.com/reddeerreavers', 'instagram', 'plain'),
  ('follow', 2, 'Facebook', 'Red Deer Reavers', 'https://www.facebook.com/profile.php?id=61596791313165', 'facebook', 'plain'),
  ('follow', 3, 'TikTok', '@red.deer.reavers', 'https://www.tiktok.com/@red.deer.reavers', 'tiktok', 'plain'),
  ('follow', 4, 'YouTube', '@RedDeerReavers', 'https://www.youtube.com/@RedDeerReavers', 'youtube', 'plain'),
  ('follow', 5, 'Discord', 'Chat with the crew', 'https://discord.gg/qzcBpnj8z4', 'discord', 'plain'),
  ('contact', 1, 'Email us', 'info@reddeerreavers.com', 'mailto:info@reddeerreavers.com', 'quill', 'plain'),
  ('contact', 2, 'Our website', 'reddeerreavers.com', 'index.html', 'keep', 'plain');

commit;
