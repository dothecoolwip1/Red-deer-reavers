-- Reavers app: the public waiver. Anyone can read and sign it, no account needed (app/#/waiver, reddeerreavers.com/waiver),
-- and every signed copy is kept where the executive can see it in the app (Safety -> Waiver).
--
--   * reavers_app_waiver_versions holds the waiver text. Each version is kept for good once anyone has signed it, so every
--     signature points at the exact words that were signed. The readable source of this first version is
--     app/supabase/waiver/waiver-2026-12.json. To change the wording, add a new migration that inserts a new version and
--     makes it the current one; never edit a version people have signed.
--   * reavers_app_waiver_signatures holds each signed copy: who signed, date of birth, contacts, emergency contact, health
--     answers, the initials on each section, the photo/video choice, the drawn signature (PNG), the typed name, a SHA-256
--     of the waiver text they saw, the time, and the IP address and browser that sent it. Nobody can edit or delete one
--     over the API. The executive can void one (with a reason) so the person signs again.
--   * HACSA's Liability Waiver can be signed in the same step (optional). It is stored as its own document
--     ('hacsa') in the versions table: the official PDF's address, a short summary and the acknowledgement the signer
--     ticks (source: app/supabase/waiver/hacsa-liability-waiver.json). The signed copy records which HACSA version was
--     accepted, the HACSA membership category, and the address and postal code HACSA's form asks for.
--   * public.reavers_waiver_current() gives the current text to anyone. public.reavers_waiver_sign() checks and saves a
--     signature from anyone (signed in or not); a signed-in member's copy is also linked to their account.
--   * The executive reads all signatures; a signed-in person reads their own. public.reavers_app_waiver_void() voids one.
--
-- The old in-app waiver (reavers_app_waivers) is left as it was, read-only history.

begin;

create table if not exists public.reavers_app_waiver_versions (
  id uuid primary key default gen_random_uuid(),
  document text not null default 'reavers' check (document in ('reavers', 'hacsa')),
  version text not null,
  effective_on date not null,
  body jsonb not null,
  body_sha256 text not null default '',
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  unique (document, version)
);
create unique index if not exists reavers_app_waiver_versions_one_current on public.reavers_app_waiver_versions (document) where is_current;

create table if not exists public.reavers_app_waiver_signatures (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.reavers_app_waiver_versions (id),
  waiver_sha256 text not null,
  season int not null,
  user_id uuid references auth.users (id) on delete set null,
  source text not null check (source in ('website', 'app')),
  role text not null check (role in ('fighter', 'trial', 'spectator', 'volunteer')),
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  date_of_birth date not null,
  is_minor boolean not null,
  email text,
  phone text,
  city text,
  address text,
  postal_code text,
  guardian_name text,
  guardian_relationship text,
  guardian_email text,
  guardian_phone text,
  minor_ack_name text,
  emergency_name text not null,
  emergency_relationship text,
  emergency_phone text not null,
  health_answers jsonb not null,
  health_flagged boolean not null,
  health_notes text,
  initials jsonb not null,
  media_consent boolean not null,
  hacsa_version_id uuid references public.reavers_app_waiver_versions (id),
  hacsa_sha256 text,
  hacsa_membership text check (hacsa_membership in ('minor', 'participant', 'volunteer', 'contractor')),
  signed_name text not null,
  signature_png text not null check (signature_png like 'data:image/png;base64,%' and length(signature_png) <= 300000),
  ip_address text,
  user_agent text,
  signed_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  void_reason text,
  check (not is_minor or (coalesce(btrim(guardian_name), '') <> '' and coalesce(btrim(guardian_phone), '') <> '')),
  check ((voided_at is null) = (void_reason is null)),
  check ((hacsa_version_id is null) = (hacsa_membership is null)),
  check (hacsa_version_id is null or (coalesce(btrim(address), '') <> '' and coalesce(btrim(postal_code), '') <> ''))
);
create index if not exists reavers_app_waiver_signatures_season_idx on public.reavers_app_waiver_signatures (season, signed_at desc);
create index if not exists reavers_app_waiver_signatures_user_idx on public.reavers_app_waiver_signatures (user_id) where user_id is not null;
create index if not exists reavers_app_waiver_signatures_recent_idx on public.reavers_app_waiver_signatures (signed_at desc);

-- The SHA-256 of each version's text, kept with it and copied onto every signature.
create or replace function private.reavers_app_waiver_version_hash() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.body_sha256 := encode(sha256(convert_to(new.body::text, 'UTF8')), 'hex');
  return new;
end
$$;
drop trigger if exists reavers_app_waiver_version_hash on public.reavers_app_waiver_versions;
create trigger reavers_app_waiver_version_hash before insert or update of body on public.reavers_app_waiver_versions
  for each row execute function private.reavers_app_waiver_version_hash();

-- A version that has been signed can't be changed or removed.
create or replace function private.reavers_app_waiver_version_lock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.reavers_app_waiver_signatures s where s.version_id = old.id or s.hacsa_version_id = old.id) then
    if tg_op = 'DELETE' then raise exception 'This waiver version has been signed, so it is kept. Add a new version instead.'; end if;
    if new.body is distinct from old.body or new.version is distinct from old.version then
      raise exception 'This waiver version has been signed, so its text cannot change. Add a new version instead.';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
drop trigger if exists reavers_app_waiver_version_lock on public.reavers_app_waiver_versions;
create trigger reavers_app_waiver_version_lock before update or delete on public.reavers_app_waiver_versions
  for each row execute function private.reavers_app_waiver_version_lock();

-- Only voiding may change a signed copy, and only once.
create or replace function private.reavers_app_waiver_signature_lock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.voided_at is not null and (new.voided_at, new.void_reason) is distinct from (old.voided_at, old.void_reason) then
    raise exception 'This waiver is already void.';
  end if;
  if (to_jsonb(new) - array['voided_at', 'voided_by', 'void_reason', 'user_id'])
     is distinct from (to_jsonb(old) - array['voided_at', 'voided_by', 'void_reason', 'user_id']) then
    raise exception 'A signed waiver cannot be changed. Void it and have the person sign again.';
  end if;
  return new;
end
$$;
drop trigger if exists reavers_app_waiver_signature_lock on public.reavers_app_waiver_signatures;
create trigger reavers_app_waiver_signature_lock before update on public.reavers_app_waiver_signatures
  for each row execute function private.reavers_app_waiver_signature_lock();

alter table public.reavers_app_waiver_versions enable row level security;
alter table public.reavers_app_waiver_signatures enable row level security;

drop policy if exists "anyone reads waiver versions" on public.reavers_app_waiver_versions;
create policy "anyone reads waiver versions" on public.reavers_app_waiver_versions for select to anon, authenticated using (true);
drop policy if exists "read own or exec signed waivers" on public.reavers_app_waiver_signatures;
create policy "read own or exec signed waivers" on public.reavers_app_waiver_signatures for select to authenticated
  using (user_id = (select auth.uid()) or (select private.reavers_app_is_exec()));

grant select on public.reavers_app_waiver_versions to anon, authenticated;
grant select on public.reavers_app_waiver_signatures to authenticated;

-- The current waiver text, for anyone, with the current HACSA waiver under 'hacsa'.
create or replace function public.reavers_waiver_current() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', v.id, 'version', v.version, 'effective_on', v.effective_on, 'sha256', v.body_sha256, 'body', v.body,
           'hacsa', (select jsonb_build_object('id', h.id, 'version', h.version, 'effective_on', h.effective_on, 'sha256', h.body_sha256, 'body', h.body)
                     from public.reavers_app_waiver_versions h where h.document = 'hacsa' and h.is_current))
  from public.reavers_app_waiver_versions v where v.document = 'reavers' and v.is_current
$$;
revoke all on function public.reavers_waiver_current() from public;
grant execute on function public.reavers_waiver_current() to anon, authenticated;

-- Signs the current waiver. p: { version_id, role, full_name, date_of_birth, email, phone, city, guardian_name,
-- guardian_relationship, guardian_email, guardian_phone, minor_ack_name, emergency_name, emergency_relationship,
-- emergency_phone, health_answers {key: bool}, health_notes, fitness_confirmed, initials {section key: text},
-- media_consent, agree, signed_name, signature_png, trap, and to sign HACSA's waiver too: hacsa (true),
-- hacsa_version_id, hacsa_membership, address, postal_code }.
create or replace function public.reavers_waiver_sign(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v public.reavers_app_waiver_versions;
  h public.reavers_app_waiver_versions;
  v_hacsa boolean := coalesce(p->>'hacsa', '') = 'true';
  v_h_member text := nullif(btrim(coalesce(p->>'hacsa_membership', '')), '');
  v_address text := nullif(left(btrim(coalesce(p->>'address', '')), 200), '');
  v_postal text := nullif(upper(left(btrim(coalesce(p->>'postal_code', '')), 12)), '');
  today date := (now() at time zone 'America/Edmonton')::date;
  t text := '';
  v_name text := left(regexp_replace(btrim(coalesce(p->>'full_name', '')), '\s+', ' ', 'g'), 120);
  v_dob date;
  v_minor boolean;
  v_role text := coalesce(nullif(btrim(p->>'role'), ''), 'fighter');
  v_email text := nullif(left(lower(btrim(coalesce(p->>'email', ''))), 200), '');
  v_phone text := nullif(left(btrim(coalesce(p->>'phone', '')), 40), '');
  v_city text := nullif(left(btrim(coalesce(p->>'city', '')), 80), '');
  v_g_name text := nullif(left(regexp_replace(btrim(coalesce(p->>'guardian_name', '')), '\s+', ' ', 'g'), 120), '');
  v_g_rel text := nullif(left(btrim(coalesce(p->>'guardian_relationship', '')), 60), '');
  v_g_email text := nullif(left(lower(btrim(coalesce(p->>'guardian_email', ''))), 200), '');
  v_g_phone text := nullif(left(btrim(coalesce(p->>'guardian_phone', '')), 40), '');
  v_ack text := nullif(left(btrim(coalesce(p->>'minor_ack_name', '')), 120), '');
  v_e_name text := left(btrim(coalesce(p->>'emergency_name', '')), 120);
  v_e_rel text := nullif(left(btrim(coalesce(p->>'emergency_relationship', '')), 60), '');
  v_e_phone text := left(btrim(coalesce(p->>'emergency_phone', '')), 40);
  v_answers jsonb := '{}'::jsonb;
  v_flag boolean := false;
  v_notes text := nullif(left(btrim(coalesce(p->>'health_notes', '')), 2000), '');
  v_initials jsonb := '{}'::jsonb;
  v_signed text := left(regexp_replace(btrim(coalesce(p->>'signed_name', '')), '\s+', ' ', 'g'), 120);
  v_png text := coalesce(p->>'signature_png', '');
  v_headers jsonb;
  v_ip text;
  v_id uuid;
  v_at timestamptz;
  q jsonb;
  s jsonb;
  ans jsonb;
  ini text;
  email_re constant text := '^[^@\s]+@[^@\s]+\.[^@\s]+$';
begin
  -- A bot filled the hidden field: say thanks and keep nothing.
  if coalesce(btrim(p->>'trap'), '') <> '' then return jsonb_build_object('ok', true, 'receipt', 'THANKYOU'); end if;

  select * into v from public.reavers_app_waiver_versions where document = 'reavers' and is_current;
  if v.id is null then raise exception 'Online waivers are not set up yet. Please sign a paper waiver at practice.' using errcode = '22023'; end if;
  if coalesce(p->>'version_id', '') <> v.id::text then
    raise exception 'The waiver was updated while you were reading it. Please reload the page and read the new version.' using errcode = '22023';
  end if;

  if v_role not in ('fighter', 'trial', 'spectator', 'volunteer') then v_role := 'fighter'; end if;
  if length(v_name) < 2 then raise exception 'Please type the participant''s full legal name.' using errcode = '22023'; end if;
  begin v_dob := (p->>'date_of_birth')::date; exception when others then v_dob := null; end;
  if v_dob is null or v_dob > today or v_dob < today - interval '110 years' then
    raise exception 'Please enter a real date of birth.' using errcode = '22023';
  end if;
  v_minor := v_dob > (today - interval '18 years')::date;   -- Alberta's age of majority is 18
  if v_email is not null and v_email !~ email_re then raise exception 'The participant''s email address does not look right.' using errcode = '22023'; end if;
  if v_g_email is not null and v_g_email !~ email_re then raise exception 'The parent or guardian''s email address does not look right.' using errcode = '22023'; end if;

  if v_minor then
    if v_g_name is null or v_g_phone is null then
      raise exception 'The participant is under 18, so a parent or legal guardian must fill in their name and phone and sign.' using errcode = '22023';
    end if;
    if lower(v_g_name) = lower(v_name) then raise exception 'The parent or guardian must be a different person from the participant.' using errcode = '22023'; end if;
    if lower(v_signed) <> lower(v_g_name) then raise exception 'The parent or guardian signs: type their full name exactly as entered above.' using errcode = '22023'; end if;
  else
    if v_email is null and v_phone is null then raise exception 'Please add an email or phone number for the participant.' using errcode = '22023'; end if;
    if lower(v_signed) <> lower(v_name) then raise exception 'To sign, type your full name exactly as entered above.' using errcode = '22023'; end if;
    v_g_name := null; v_g_rel := null; v_g_email := null; v_g_phone := null; v_ack := null;
  end if;

  if length(v_e_name) < 2 or length(regexp_replace(v_e_phone, '\D', '', 'g')) < 7 then
    raise exception 'Please add an emergency contact name and phone number.' using errcode = '22023';
  end if;
  if lower(v_e_name) = lower(v_name) then raise exception 'The emergency contact should be someone other than the participant.' using errcode = '22023'; end if;

  -- Every health question answered yes or no.
  for q in select * from jsonb_array_elements(v.body->'medical_questions') loop
    ans := p->'health_answers'->(q->>'key');
    if ans is null or jsonb_typeof(ans) <> 'boolean' then
      raise exception 'Please answer every health question yes or no.' using errcode = '22023';
    end if;
    v_answers := v_answers || jsonb_build_object(q->>'key', ans);
    if ans = 'true'::jsonb then v_flag := true; end if;
  end loop;
  if v_flag and v_notes is null then
    raise exception 'You answered yes to a health question: please add a few words about it for the coach and first aider.' using errcode = '22023';
  end if;
  if coalesce(p->>'fitness_confirmed', '') <> 'true' then raise exception 'Please confirm the health and fitness declaration.' using errcode = '22023'; end if;

  -- Initials on every section that asks for them (the adult release or the guardian agreement, whichever applies).
  for s in select * from jsonb_array_elements(v.body->'sections') loop
    continue when coalesce((s->>'initial')::boolean, false) is false;
    continue when s->>'who' = 'adult' and v_minor;
    continue when s->>'who' = 'minor' and not v_minor;
    ini := upper(left(btrim(coalesce(p->'initials'->>(s->>'key'), '')), 5));
    if ini !~ '^[[:alpha:]][[:alpha:].\- '']{0,4}$' then
      raise exception 'Please initial section "%".', s->>'heading' using errcode = '22023';
    end if;
    v_initials := v_initials || jsonb_build_object(s->>'key', ini);
  end loop;

  -- HACSA's waiver, when they chose to sign it too.
  if v_hacsa then
    select * into h from public.reavers_app_waiver_versions where document = 'hacsa' and is_current;
    if h.id is null or coalesce(p->>'hacsa_version_id', '') <> h.id::text then
      raise exception 'The HACSA waiver changed while you were reading it. Please reload the page.' using errcode = '22023';
    end if;
    if v_minor and v_dob > (today - interval '5 years')::date then
      raise exception 'HACSA''s waiver covers participants aged 5 and up.' using errcode = '22023';
    end if;
    if v_minor then v_h_member := 'minor';
    elsif v_h_member is null or v_h_member not in ('participant', 'volunteer', 'contractor') then
      raise exception 'Choose your HACSA membership type.' using errcode = '22023';
    end if;
    if v_address is null or v_postal is null then
      raise exception 'HACSA''s waiver needs your address and postal code.' using errcode = '22023';
    end if;
    if coalesce(p->>'hacsa_agree', '') <> 'true' then
      raise exception 'Tick the box to confirm you have read and are signing HACSA''s waiver.' using errcode = '22023';
    end if;
  else
    v_h_member := null;
  end if;

  if jsonb_typeof(p->'media_consent') <> 'boolean' then raise exception 'Please choose yes or no for photos and video.' using errcode = '22023'; end if;
  if coalesce(p->>'agree', '') <> 'true' then raise exception 'Please tick the box to confirm you have read and agree to the waiver.' using errcode = '22023'; end if;
  if v_png not like 'data:image/png;base64,%' or length(v_png) < 1500 then raise exception 'Please draw your signature in the box.' using errcode = '22023'; end if;
  if length(v_png) > 300000 then raise exception 'That signature image is too large. Please clear it and sign again.' using errcode = '22023'; end if;

  -- Flood guard: at most 300 signatures an hour (a busy demo day), and the same person once every 2 minutes.
  if (select count(*) from public.reavers_app_waiver_signatures where signed_at > now() - interval '1 hour') >= 300 then
    raise exception 'A lot of people are signing right now. Please try again in a few minutes.' using errcode = '53400';
  end if;
  select id, signed_at into v_id, v_at from public.reavers_app_waiver_signatures
   where signed_at > now() - interval '2 minutes' and lower(full_name) = lower(v_name) and date_of_birth = v_dob and voided_at is null
   order by signed_at desc limit 1;
  if v_id is not null then
    return jsonb_build_object('ok', true, 'id', v_id, 'receipt', upper(left(replace(v_id::text, '-', ''), 8)), 'signed_at', v_at,
                              'is_minor', v_minor, 'waiver_sha256', v.body_sha256, 'version', v.version, 'repeat', true);
  end if;

  begin v_headers := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then v_headers := null; end;
  v_ip := coalesce(v_headers->>'cf-connecting-ip', v_headers->>'x-real-ip', btrim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)));

  insert into public.reavers_app_waiver_signatures (
    version_id, waiver_sha256, season, user_id, source, role, full_name, date_of_birth, is_minor, email, phone, city,
    address, postal_code, hacsa_version_id, hacsa_sha256, hacsa_membership,
    guardian_name, guardian_relationship, guardian_email, guardian_phone, minor_ack_name,
    emergency_name, emergency_relationship, emergency_phone, health_answers, health_flagged, health_notes,
    initials, media_consent, signed_name, signature_png, ip_address, user_agent)
  values (
    v.id, v.body_sha256, extract(year from today)::int, auth.uid(), case when auth.uid() is null then 'website' else 'app' end,
    v_role, v_name, v_dob, v_minor, v_email, v_phone, v_city,
    v_address, v_postal, case when v_hacsa then h.id end, case when v_hacsa then h.body_sha256 end, v_h_member,
    v_g_name, v_g_rel, v_g_email, v_g_phone, v_ack,
    v_e_name, v_e_rel, v_e_phone, v_answers, v_flag, v_notes,
    v_initials, (p->>'media_consent')::boolean, v_signed, v_png, nullif(left(v_ip, 64), ''), left(v_headers->>'user-agent', 400))
  returning id, signed_at into v_id, v_at;

  return jsonb_build_object('ok', true, 'id', v_id, 'receipt', upper(left(replace(v_id::text, '-', ''), 8)), 'signed_at', v_at,
                            'is_minor', v_minor, 'waiver_sha256', v.body_sha256, 'version', v.version,
                            'hacsa_membership', v_h_member, 'hacsa_sha256', case when v_hacsa then h.body_sha256 end);
end
$$;
revoke all on function public.reavers_waiver_sign(jsonb) from public;
grant execute on function public.reavers_waiver_sign(jsonb) to anon, authenticated;

-- The executive voids a signed copy (wrong details, signed for the wrong person) so it no longer counts.
create or replace function public.reavers_app_waiver_void(p_id uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.reavers_app_is_exec() then raise exception 'Only the executive can void a waiver.' using errcode = '42501'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Say why the waiver is being voided.' using errcode = '22023'; end if;
  update public.reavers_app_waiver_signatures
     set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 500)
   where id = p_id and voided_at is null;
  if not found then raise exception 'That waiver was not found, or is already void.' using errcode = 'P0002'; end if;
end
$$;
revoke all on function public.reavers_app_waiver_void(uuid, text) from public;
grant execute on function public.reavers_app_waiver_void(uuid, text) to authenticated;

-- The first versions (sources: app/supabase/waiver/waiver-2026-12.json and hacsa-liability-waiver.json).
insert into public.reavers_app_waiver_versions (document, version, effective_on, body, is_current)
values ('reavers', '2026-12', date '2026-12-10', $wv${
  "title": "Release of Liability, Waiver of Claims, Assumption of Risks and Indemnity Agreement",
  "minor_title": "Informed Consent, Assumption of Risks and Parent or Guardian Release and Indemnity Agreement",
  "organization": "Red Deer Reavers Guild",
  "warning": "BY SIGNING THIS DOCUMENT YOU WILL GIVE UP CERTAIN LEGAL RIGHTS, INCLUDING THE RIGHT TO SUE OR CLAIM COMPENSATION FOLLOWING AN ACCIDENT. PLEASE READ CAREFULLY.",
  "minor_warning": "THIS DOCUMENT AFFECTS YOUR LEGAL RIGHTS AND THOSE OF YOUR CHILD. A PARENT OR LEGAL GUARDIAN MUST READ AND SIGN IT FOR ANY PARTICIPANT UNDER 18. PLEASE READ CAREFULLY.",
  "sections": [
    {
      "key": "parties",
      "heading": "1. Who this agreement is with and what it covers",
      "who": "all",
      "body": [
        "This agreement is between the participant named below (and, for a participant under 18, the parent or legal guardian who signs it) and the Red Deer Reavers Guild, a non-profit society in Red Deer, Alberta (the \"Club\").",
        "\"Releasees\" means the Club and its directors, officers, members, team captains, coaches, instructors, marshals, referees, volunteers, employees, agents, sponsors and representatives; the Historical Armored Combat Sports Association (\"HACSA\"), the national body the Club belongs to, and its directors, organizers and representatives; the organizers, affiliates and sponsors of any tournament, event or demonstration I take part in; the owners, operators and occupiers of any facility, field or property where Activities take place; and each of their successors and assigns.",
        "\"Activities\" means everything I take part in with or through the Club, including: practices, sparring and drills; buhurt, group melee, duels, profights and all other forms of full-contact armoured combat with blunted steel weapons; striking, grappling, takedowns, throws and falls; conditioning and fitness training; demonstrations, shows, school and community events, tournaments and competitions, whether hosted by the Club, sanctioned by HACSA or run by others; trying a practice for the first time; watching, filming, marshalling or volunteering at any of these; using, fitting, borrowing, repairing or transporting armour, weapons and other equipment; and travel to, from and between any of these.",
        "This agreement covers all Activities from the date I sign it until December 31 of that year, and continues after that until I sign a newer version of the Club's waiver or tell the Club in writing that I withdraw from it. Withdrawing does not undo this agreement for anything that happened before."
      ]
    },
    {
      "key": "risks",
      "heading": "2. Description of risks",
      "who": "all",
      "initial": true,
      "body": [
        "Buhurt is a full-contact combat sport. Fighters in steel armour deliberately strike each other with blunted steel weapons (swords, axes, polearms, maces and shields) as hard as they can, and push, grapple, trip and throw each other to the ground, often several fighters against one. Armour reduces some injuries but does not prevent them, and it creates risks of its own. Injuries are common, and some are serious, permanent or fatal.",
        "The risks, dangers and hazards of the Activities include, but are not limited to:",
        "• Head injury: concussion, repeated or cumulative brain injury, second-impact syndrome, skull fracture, bleeding in the brain, and long-term effects on memory, mood and thinking, even with a helmet on;",
        "• Neck, spine and nerve injury, including spinal cord injury, paralysis and death;",
        "• Broken bones, dislocations, torn ligaments, tendons and muscles, joint damage, and injuries to the hands, fingers, knees and ankles;",
        "• Cuts, punctures, bruising, crush injuries and internal injuries, including injuries to the eyes, face, teeth, throat, groin and organs, from weapons, armour edges, broken equipment and other fighters;",
        "• Being struck, fallen on or piled on by one or more fighters, including fighters heavier than me, during group fights and takedowns;",
        "• Overheating, heat exhaustion, heat stroke, dehydration, exhaustion, breathing difficulty, fainting, and heart attack, stroke or other cardiac events brought on by hard exertion in heavy armour;",
        "• Failure, breakage or poor fit of armour, helmets, weapons, shields and other equipment, whether my own, borrowed from the Club or belonging to someone else, including parts that break off and fly;",
        "• Weapons, shields, pieces of broken equipment and fighters leaving the fighting area and striking marshals, volunteers, other fighters or spectators;",
        "• The condition of floors, fields, mats, barriers, lighting and facilities, slipping, tripping and weather;",
        "• Mistakes, carelessness or poor judgment by other participants, coaches, marshals, volunteers and the Club, including in teaching, matching fighters, inspecting armour and stopping fights;",
        "• Infections and communicable illness, including from shared equipment;",
        "• Delays in first aid or emergency medical care, and first aid that does not prevent harm;",
        "• Travel to and from Activities;",
        "• Loss of, theft of or damage to personal property.",
        "I understand that these risks cannot be removed without changing the nature of the sport, and that some of them may be caused by the NEGLIGENCE OF THE RELEASEES."
      ]
    },
    {
      "key": "assumption",
      "heading": "3. Assumption of risks",
      "who": "all",
      "initial": true,
      "body": [
        "I am taking part in the Activities voluntarily. I have read and understand the description of risks above. I FREELY ACCEPT AND FULLY ASSUME ALL SUCH RISKS, DANGERS AND HAZARDS AND THE POSSIBILITY OF PERSONAL INJURY, DEATH, PROPERTY DAMAGE OR LOSS RESULTING FROM THEM, including the risks that come from the negligence of the Releasees.",
        "I understand that I can stop at any time, that nobody can make me fight, and that being in armour or being matched against another fighter does not mean I am ready or safe."
      ]
    },
    {
      "key": "rules",
      "heading": "4. Safety rules",
      "who": "all",
      "initial": true,
      "body": [
        "I will: follow the Club's safety rules, HACSA's rules and regulations, the rules of any event I attend, and every instruction from a coach, captain or marshal, including the instruction to stop (\"HOLD\") right away; accept that a marshal's decision is final during active combat; fight only in armour and with weapons that meet the rules in force and that have passed inspection; never hide an illegal change to my equipment, and report any defect in my own or anyone else's equipment as soon as I see it; and stay outside the fighting area and behind any barrier when I am not fighting.",
        "I will control my strikes to the rules, the target and the situation; I will never deliberately strike an opponent who is down, who is signalling distress, or whose equipment has failed, never foul on purpose, and never retaliate after a call. When an opponent is at risk of injury, their safety comes before scoring. I will train within my partners' limits and the limits of my own experience.",
        "I will never fight, spar or marshal while impaired by alcohol, cannabis, drugs or medication, and I will not use, carry or share substances banned in sport. I will tell a coach or marshal before I take part if my equipment is damaged or does not fit, or if anything about my health has changed.",
        "If I believe any Activity, piece of equipment or condition is unsafe, I will refuse to take part in it and report it right away to a coach, marshal, Club director or HACSA representative.",
        "If I take a blow to the head and have any sign or symptom of a concussion (such as headache, dizziness, confusion, nausea, blurred vision, ringing ears, or not feeling right), I will stop immediately, tell a coach or marshal, and not return to contact until I have been assessed and cleared in writing by a physician or nurse practitioner. I will follow every medical suspension, concussion protocol and return-to-play requirement of the Club, HACSA and any event I attend.",
        "The Club may refuse, stop or remove anyone from any Activity at any time for safety, and may change or cancel any Activity. I understand that the Club's safety measures, inspections and first aid are there to reduce risk, not to guarantee my safety, and that I am responsible for my own safety and my own equipment."
      ]
    },
    {
      "key": "conduct",
      "heading": "5. Conduct, policies and insurance",
      "who": "all",
      "initial": true,
      "body": [
        "I will treat opponents, teammates, coaches, marshals, volunteers, medical staff, spectators and venue staff with respect, on the field, at events, while travelling and online. I will not harass, bully, haze, threaten, intimidate, abuse or discriminate against anyone, and I will report any of that I experience or see to a Club director or HACSA representative. I understand that reports made in good faith are protected from retaliation.",
        "I agree to follow the Club's bylaws, safety rules and policies, and the HACSA policies that apply to Club members and fighters: its Code of Conduct, Code of Chivalry & Honorable Conduct, Harassment Policy and Social Media Policy, posted at hacsacanada.com/policies, as each is updated from time to time.",
        "I will meet the insurance, membership and eligibility requirements the Club or HACSA tells me about for an Activity (for example, a current HACSA membership to compete at a sanctioned event), and I understand I may not take part until I do.",
        "I understand that breaking these rules or policies can lead to a warning, removal from an Activity, suspension or loss of membership, and that the Club may share what happened with HACSA or event organizers."
      ]
    },
    {
      "key": "health",
      "heading": "6. Health and fitness declaration",
      "who": "all",
      "initial": true,
      "body": [
        "I confirm that I am (or my child is) in good health and physically fit enough to take part in strenuous full-contact combat in heavy armour. I have answered the health questions on this form truthfully and completely. If I answered \"yes\" to any of them, or if I have any doubt about my fitness, I will get advice from a physician before taking part, and I will talk to a coach before I spar. I will tell the Club about any change to my health.",
        "I understand the Club does not give medical advice or medical examinations and relies on my answers."
      ]
    },
    {
      "key": "medical",
      "heading": "7. Consent to first aid and emergency treatment",
      "who": "all",
      "body": [
        "If I am injured or ill during an Activity, I consent to first aid by Club volunteers, and to the Club calling emergency services and arranging transport to hospital and emergency medical treatment as it believes necessary, if I cannot consent myself or my parent or guardian cannot be reached in time.",
        "I am responsible for all costs of that care and transport, including ground or air ambulance fees, which Alberta Health Care Insurance does not fully cover. I understand the Club does not carry accident or medical insurance for participants unless it has told me otherwise in writing, and that I should consider my own.",
        "The Club may share the emergency contact and health information on this form with first aiders, emergency responders and medical staff treating me."
      ]
    },
    {
      "key": "release",
      "heading": "8. Release of liability, waiver of claims and indemnity",
      "who": "adult",
      "initial": true,
      "body": [
        "In return for the Club allowing me to take part in the Activities and use its equipment and facilities, I agree:",
        "(a) TO WAIVE ANY AND ALL CLAIMS that I have or may have in the future against the Releasees, and TO RELEASE THE RELEASEES from any and all liability for any loss, damage, expense or injury, including death, that I may suffer, or that my next of kin may suffer, resulting from my participation in the Activities, DUE TO ANY CAUSE WHATSOEVER, INCLUDING NEGLIGENCE, BREACH OF CONTRACT, OR BREACH OF ANY STATUTORY OR OTHER DUTY OF CARE, INCLUDING ANY DUTY OF CARE OWED UNDER THE OCCUPIERS' LIABILITY ACT (ALBERTA), AND ALSO INCLUDING THE FAILURE ON THE PART OF THE RELEASEES TO SAFEGUARD OR PROTECT ME FROM THE RISKS, DANGERS AND HAZARDS OF THE ACTIVITIES REFERRED TO ABOVE;",
        "(b) TO HOLD HARMLESS AND INDEMNIFY THE RELEASEES from any and all liability for any damage to the property of, or personal injury to, any third party, resulting from my participation in the Activities;",
        "(c) that this agreement is binding on me and on my heirs, next of kin, executors, administrators, assigns and legal representatives, in the event of my death or incapacity; and",
        "(d) that the Releasees are entitled to rely on this agreement, and that if any claim is brought against them in breach of it, I will pay their legal costs of defending it."
      ]
    },
    {
      "key": "guardian",
      "heading": "8. Parent or guardian consent, release and indemnity",
      "who": "minor",
      "initial": true,
      "body": [
        "I am the parent or legal guardian of the participant named on this form (my \"child\"), who is under 18. I have read this agreement, including the description of risks, and I have explained the risks and the safety rules to my child in words my child understands.",
        "(a) I consent to my child taking part in the Activities, and I accept and assume the risks of the Activities on behalf of my child and myself, including the risks that come from the NEGLIGENCE OF THE RELEASEES.",
        "(b) I WAIVE ANY AND ALL CLAIMS that I personally have or may have in the future against the Releasees, and RELEASE THE RELEASEES from all liability for any loss, damage or expense that I may suffer (including medical, travel and care costs and loss of income) because of my child's participation in the Activities, DUE TO ANY CAUSE WHATSOEVER, INCLUDING NEGLIGENCE, BREACH OF CONTRACT, OR BREACH OF ANY STATUTORY OR OTHER DUTY OF CARE, INCLUDING UNDER THE OCCUPIERS' LIABILITY ACT (ALBERTA).",
        "(c) TO THE FULLEST EXTENT THE LAW ALLOWS, I AGREE TO HOLD HARMLESS AND INDEMNIFY THE RELEASEES from any and all liability, claims and costs, including legal costs, arising from my child's participation in the Activities, including any claim brought by or on behalf of my child.",
        "(d) I will make sure my child follows the safety rules and the instructions of coaches and marshals, and I will tell the Club about any change in my child's health. I understand the Club may set age, size and gear limits on what my child may do, and that youth take part only in the programs and with the equipment the Club allows.",
        "I understand that, under Alberta law, a parent may not be able to give up a child's own right to make a claim, and that this agreement is still my informed consent, my own release, my promise to indemnify and my confirmation that my child and I understand and accept the risks."
      ]
    },
    {
      "key": "media",
      "heading": "9. Photos and video",
      "who": "all",
      "body": [
        "Practices and events are often photographed and filmed by the Club, its members, the media and spectators. My choice below about photos and video is separate from the rest of this agreement and does not affect whether I can take part.",
        "If I say yes, I allow the Club to take and use photos, video and audio recordings of me (or my child) from Activities, and my (or my child's) first name or fighter name, on its website, social media, posters, fundraising, sponsor and grant materials, without payment, and I understand the Club will not sell them to anyone. I can change my mind at any time by emailing info@reddeerreavers.com; the Club will stop new uses, but cannot recall things already printed or posted by others.",
        "If I say no, the Club will try not to feature me (or my child) in what it posts, but I understand it cannot control photos taken by spectators, the media or other clubs at public events.",
        "When I post photos, video or personal details of other people from Club or HACSA activities, I will get their permission first and take the post down if they, the Club or HACSA ask. I will not record or share anything from change rooms, first aid areas or private meetings."
      ]
    },
    {
      "key": "privacy",
      "heading": "10. Your information",
      "who": "all",
      "body": [
        "The Club keeps this signed agreement, my answers and my signature as a record for safety, insurance and legal purposes, as described in its privacy policy at reddeerreavers.com/privacy. Health information is seen only by the Club's executive and by first aiders and responders in an emergency. The Club keeps signed waivers for as long as a claim could be made and its insurer requires, and longer for participants under 18."
      ]
    },
    {
      "key": "general",
      "heading": "11. General terms",
      "who": "all",
      "body": [
        "This agreement is governed by the laws of the Province of Alberta and the federal laws of Canada that apply there. Any dispute about it or about the Activities will be dealt with only by the courts of Alberta.",
        "This agreement is intended to be as broad and inclusive as the law of Alberta allows. If any part of it is found to be invalid or unenforceable, the rest of it remains in full force, and that part will be read as narrowly as needed to make it enforceable.",
        "This is the entire agreement about its subject, and it replaces any earlier waiver I signed with the Club for the same period. No statement by anyone at the Club changes it unless it is in writing and signed by a Club director."
      ]
    },
    {
      "key": "esign",
      "heading": "12. Electronic signature and declaration",
      "who": "all",
      "body": [
        "I agree to sign this agreement electronically. My signature drawn on screen, and my full name typed below, are my legal signature, with the same force as a handwritten signature on paper, as allowed by the Electronic Transactions Act (Alberta). The Club will keep an electronic copy of this agreement exactly as I signed it, with the date, time and the device information sent by my browser, and I can ask for a copy at any time. I can also ask to sign a paper copy instead.",
        "I CONFIRM THAT I HAVE READ AND UNDERSTOOD THIS AGREEMENT BEFORE SIGNING IT, THAT I HAD THE CHANCE TO ASK QUESTIONS AND TO GET INDEPENDENT LEGAL ADVICE, THAT I AM AWARE THAT BY SIGNING IT I AM WAIVING CERTAIN LEGAL RIGHTS WHICH I OR MY HEIRS, NEXT OF KIN, EXECUTORS, ADMINISTRATORS AND ASSIGNS MAY HAVE AGAINST THE RELEASEES, AND THAT I AM SIGNING IT FREELY AND VOLUNTARILY. I confirm that I am 18 or older, and that the information I have given is true."
      ]
    }
  ],
  "medical_questions": [
    {
      "key": "concussion",
      "text": "Have you had a concussion or head injury in the last 12 months, or more than two concussions ever, or do you still have symptoms from one?"
    },
    {
      "key": "heart",
      "text": "Has a doctor ever said you have a heart condition or high blood pressure, or do you get chest pain, palpitations or unusual shortness of breath when you exercise?"
    },
    {
      "key": "fainting",
      "text": "Do you have epilepsy or seizures, or have you fainted or blacked out in the last 12 months?"
    },
    {
      "key": "injury",
      "text": "Have you had surgery, a broken bone, or a neck, back or joint injury in the last 6 months, or do you have one that still limits you?"
    },
    {
      "key": "blood",
      "text": "Do you take blood thinners, or have a bleeding or clotting disorder?"
    },
    {
      "key": "breathing",
      "text": "Do you have asthma, diabetes, a severe allergy, or another condition that may need medication or help during exercise?"
    },
    {
      "key": "pregnant",
      "text": "Are you pregnant?"
    },
    {
      "key": "other",
      "text": "Is there anything else about your health that could affect your safety in full-contact combat, or that a first aider should know?"
    }
  ]
}$wv$::jsonb, true),
       ('hacsa', '2026-12', date '2026-12-10', $hw${
  "title": "HACSA Liability Waiver",
  "organization": "Historical Armored Combat Sports Association (HACSA Canada)",
  "document_url": "https://www.hacsacanada.com/_files/ugd/6f1a25_e81a957d885c441f904c19336c45cf72.pdf",
  "policies_url": "https://www.hacsacanada.com/policies",
  "intro": "HACSA is the national body the Reavers belong to. Its own Liability Waiver is needed before you take part in HACSA-sanctioned activity, such as HACSA tournaments, events and demonstrations. You can sign it here at the same time as the Club's waiver.",
  "summary": [
    "You accept the risks of armoured combat and other medieval re-enactment activities, and confirm you have no medical condition that prevents you taking part and will report changes to your health.",
    "You will follow HACSA's rules and insurance requirements, and will refuse to continue and report to a HACSA director or representative anything you feel is unsafe.",
    "You release HACSA, its members and organizers, and tournament organizers, their affiliates and sponsors, from claims for injury, loss or damage, even where negligence contributed, binding your heirs and executors.",
    "You agree to HACSA's bylaws, rules and regulations, code of conduct, harassment and violence prevention policy and social media policy.",
    "You consent to being photographed and filmed at HACSA events, and to HACSA using that material for promotion and training.",
    "Alberta law governs it. A parent or guardian signs for participants aged 5 to 17."
  ],
  "summary_note": "This is a short summary, not the waiver. Read the full HACSA document before you sign; it is what you are agreeing to.",
  "acknowledgement": "I have opened and read HACSA's Liability Waiver at the link above. By ticking this box and signing below, I sign it electronically, as the participant or as the parent or guardian of a participant aged 5 to 17, and I agree to be bound by it as if I had signed the paper form.",
  "membership_options": [
    {
      "key": "minor",
      "label": "Minor (under 18)"
    },
    {
      "key": "participant",
      "label": "Participant"
    },
    {
      "key": "volunteer",
      "label": "Volunteer"
    },
    {
      "key": "contractor",
      "label": "Contractor"
    }
  ]
}$hw$::jsonb, true)
on conflict (document, version) do nothing;

commit;
