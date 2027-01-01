# Reavers site and app audit, 2027-01-01

Paused partway at Garrett's request (credit went to other projects). **Nothing was fixed yet, no database or live server was touched.** This file keeps the findings so the work can be picked up later.

## Which repo is live
- `Red-deer-reavers` is the live site (reddeerreavers.com, Cloudflare Pages from `main`) plus the club app at `/app/`.
- `Reavers-Site` is retired: PR #12 made every page forward to reddeerreavers.com.

## What was run
- `npm ci && npm run verify` on `main` (7f1622e): passed (app tests, build, 25 HTML pages, 35 gallery images).
- `app/supabase/tests/run.sh` against a throwaway local Postgres 16: "RLS checks passed". It uses stubs for the BuhurtOS functions, so it does not test the real ones.
- Everything else below comes from reading the code. Nothing was checked live. Phone layout was not checked.

## Public site (high first)
1. **Site editor changes only show on the home page.** `site-content.js:19` asks for `page=team` while the editor saves `team.html` (Cloudflare strips `.html`). Fix: `(last || "index").replace(/\.html$/,"") + ".html"`.
2. **Offline cache never matches.** `sw.js:13-33` precaches `?v=39` files, pages load `?v=45` (`partials.mjs` `V`). Offline pages load with no CSS or JS. Fix: write `sw.js` version from `V` at build.
3. **Service worker registered under two URLs** (`app.js:47` `sw.js?v=26`, `members.html:172` `?v=27`), so it reinstalls (~700 KB) when moving between pages.
4. **`_headers` has no security headers** (no CSP, frame-ancestors, nosniff, Referrer-Policy, HSTS). Any site can frame `/?reavers-edit=1`.
5. Event "today" uses UTC (`buhurtos.js:184`, `app.js:275`): events turn "past" after ~5 PM Alberta time. `team-data.js:54` does it right.
6. Hide list fails open: if the team API is down, hidden fighters reappear (`team-data.js:87`, `fighter.js:26`).
7. Test-event filter may miss rows past the server's 1000-row cap (`buhurtos.js:82`, unconfirmed).
8. No timeout on the team data request (`team-data.js:7`); pages and the community form can hang.
9. `members.json` (10 people with height/weight) and 48 MB of original gallery JPGs are published (`build-site.mjs:13,24`); one photo has a GPS EXIF tag (coordinates unconfirmed).
10. Service worker serves `*.json` and gallery manifest cache-first forever; cache never shrinks.
11. Low: meeting links and push `data.route` not checked for `https:` (`member-portal.js:753,777`, `reavers-sw.js:7`); Square checkout URL not checked (`store.js:129`); spam trap field named `website` can be autofilled; `gender` fetched but unused (`buhurtos.js:159`); README has the two service worker roles backwards.

## Database and edge functions (no Critical found)
- **H1 (in BuhurtOS):** a Secretary can appoint themselves Treasurer (`BuhurtOS/.../20261013000100_club_membership_dues_voting.sql:160-163, 408-432`), which gives full Reavers finance. Garrett's super admin is safe only if his account has `platform_roles.role='owner'` (unconfirmed on the server).
- **M1:** SSRF in `reavers-social`: post media URLs are fetched server-side with no allow-list (`_shared/socialPlatforms.ts:112` and others). Bluesky `service` field too.
- **M2:** calendar editors can mark a registration "paid by Square" through UPDATE (`20261112000000_reavers_app_event_signups.sql:252-253`).
- **M3:** anonymous event sign-ups have no rate limit; holds can fill capacity.
- **M4:** ledger editors can edit or delete Square/Stripe/reimbursement rows; `created_by` set by client.
- Low: anon can read `updated_by` on site links (L1); bot can be pointed at non-Reavers people (L2); edge functions don't know officer/probation tiers (L3); Stripe empty-secret guard, Discord replay, non-constant-time cron compare, raw error messages (L4); open redirect after payment (L5); reimbursement name/receipt path free text (L6); 56 real names with payment status in a migration file (L7, fine if repo stays private); team found by slug not UUID (L9).

## Changes that would need applying to the server (none made)
M1, M2, M3, M4, L1, L2, L6, L9 need migrations (apply via the BuhurtOS Home server workflow). H1 is a BuhurtOS migration. L3, L4, L5 are edge function changes only.

## Tests worth adding (no new deps)
sw precache vs `V`; Edmonton "today" date; site-content page name; `_headers` and redirect loops; nothing private in `_site`.
