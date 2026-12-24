-- Reavers fighter profiles: a 3D model of the fighter (Dec 24 2026).
--
-- model_url is the full-quality model (a .glb, up to 4K textures) used on computers; model_lite_url is an optional lighter
-- copy used on phones. Both are an https address or a path on the site, like photo_url. The website's 3D page
-- (fighter3d.html) plays the model's moves and puts the club's buhurt weapons and shields in its hands.
--
-- Model files go in their own public bucket, reavers-fighter-models, under fighters/<fighter id>/. The fighter can upload
-- to their own folder and anyone who can edit the Team page to any fighter's, the same rule as action photos.
-- Additive only: existing profiles keep working with no model (both columns start empty). Apply after
-- 20261111020000_reavers_app_fighter_profiles.sql.

begin;

alter table public.reavers_app_fighter_profiles
  add column model_url text check (model_url is null or (char_length(model_url) <= 2000 and model_url ~* '^(https://[^\s]+|/(?!/)[^\s]*)$')),
  add column model_lite_url text check (model_lite_url is null or (char_length(model_lite_url) <= 2000 and model_lite_url ~* '^(https://[^\s]+|/(?!/)[^\s]*)$'));

-- Visitors read the new columns on profiles that are turned on (the row policy already limits them to show_on_site).
grant select (model_url, model_lite_url) on public.reavers_app_fighter_profiles to anon;

-- Big files: a 4K model is often 20 to 60 MB. The server's own upload limit can be lower than the bucket's.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reavers-fighter-models', 'reavers-fighter-models', true, 104857600,
        array['model/gltf-binary', 'model/gltf+json', 'application/octet-stream'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "reavers fighter model upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'reavers-fighter-models'
    and (storage.foldername(name))[1] = 'fighters'
    and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and lower(name) ~ '\.(glb|gltf)$'
    and ((select private.reavers_app_can_edit('team'))
         or (select private.reavers_app_is_my_fighter_folder((storage.foldername(name))[2])))
  );

commit;
