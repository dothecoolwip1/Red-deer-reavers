# Members area (in the Reavers app)

Since December 2026 the members area is part of the Reavers app at **app.reddeerreavers.com** (`app/`). Members sign in once and find
everything in one place: meetings and votes, their membership, notices, practice, fighter profiles and, for the executive, the club's tools.
The old page `members.html` only forwards: `members.html?view=…&meeting=…` opens the matching app page (`oldLinkTarget` in
`app/src/data/club.ts`), so links already shared keep working.

## One account

The app signs in to the same Supabase Auth project as BuhurtOS, so creating an account in the app creates the BuhurtOS account itself and an
existing BuhurtOS account signs in unchanged. Sign-in: Google, Discord, email and password, or an emailed code; create account; forgot password.
A first-time profile step (BuhurtOS's own `complete_my_profile`) runs once.

Everyone signed in gets the **Club** pages, even before they're on the team roster: that is how new people join. The rest of the app follows
the access tiers (`app/src/lib/roles.ts`, migration `20261209000000_reavers_app_club_tiers.sql`).

## What's where

| App page | What it is |
| --- | --- |
| Home | Anything that needs you (a vote waiting for your ballot, a nomination), your membership at a glance, the next meetings, notices |
| Club › Meetings and votes | Upcoming and past meetings. Each meeting (`#/meetings/<id>`): open votes first, RSVP and proxy, who is invited, agenda, topics, nominations (AGM), help, results |
| Club › Notices | Everything the executive has posted, pinned first |
| Club › My membership | Membership record and voting status, the application to join, fighter profile, notifications, installing the app, help |
| Club admin › Run meetings | Schedule meetings and votes; per meeting: people and check-in, topics, nominations, voting, records (printable list, CSV, official record, proxies), details |
| Club admin › Membership | Approve applications, the yearly fee, who can vote, CSV |
| Club admin › Post notices | Write, pin, archive notices |
| Club admin › Fee history | Every change to a yearly fee |

A **Vote now** bar follows the member on every page while a ballot of theirs is waiting.

**Club admin** shows for whoever the database says is a current office holder (`club_membership_overview.can_view_roster`): the President,
Vice President, Secretary, Treasurer and Directors. Inside, only the President, Secretary or Treasurer change the meeting itself, check people in,
run votes and change fees; the database enforces that.

## Database

Everything is decided by the BuhurtOS database (`club_*` and `club_meeting_*` functions; design and setup in the BuhurtOS repository,
`docs/runbooks/CLUB_MEMBERSHIP.md`). Ballots are secret: nobody can read how anyone voted. The app needs `club_meetings_list` and
`club_meeting_view` (BuhurtOS migration `20261018040000_club_meetings_reusable.sql`).

## Notifications and installing

`app/public/sw.js` shows phone notifications (BuhurtOS web push: `push_public_key`, `register_push_device`); it caches nothing.
`app/public/manifest.webmanifest` lets phones install the app. Phones that turned on notifications in the old members area keep getting them;
tapping one opens the app.
