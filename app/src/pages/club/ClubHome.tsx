import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { DUES, MEMBERSHIP, greeting, isUpcoming, rpc, type Row } from "../../data/club";
import { Pill } from "../../ui";
import { useClub } from "./ClubContext";
import { MeetingRow } from "./Meetings";
import { AlertsButton, InstallCard } from "./Membership";
import { NoticesCard } from "./Notices";

// The club part of Home: anything that needs you (a vote waiting for your ballot, a nomination to answer), where your membership
// stands, the next meetings and the latest notices.

export function ClubHome() {
  const club = useClub();
  if (club.demo) return null;
  if (club.loading) return <p className="muted" aria-busy="true">Loading your membership…</p>;
  if (club.error) return <p className="error" role="alert">{club.error}</p>;
  const m = club.mine;
  const rows: Row[] = club.meetings?.meetings || [];
  const needVote = rows.filter(x => x.to_vote > 0);
  const total = needVote.reduce((s, x) => s + x.to_vote, 0);
  const next = rows.filter(x => isUpcoming(x)).slice(0, 3);
  const offices: string[] = (club.overview?.offices || []).map((x: Row) => x.label);
  return (
    <div className="club-home">
      {total > 0 && <section className="card club-card needs-you">
        <p className="kicker">Needs you now</p>
        <h2>{total === 1 ? "A vote is waiting for your ballot" : `${total} votes are waiting for your ballot`}</h2>
        <div className="row-btns">{needVote.map(x => <Link key={x.id} className="button primary" to={`/meetings/${x.id}?vote=1`}>Vote now: {x.title}</Link>)}</div>
      </section>}
      <NominatedBanner />
      {m ? <section className="card club-card glance">
        <div className="glance-name"><span className="muted">{greeting()},</span> {String(m.full_name).split(" ")[0]}
          <small className="muted"> {offices.length ? offices.join(", ") + " · " : ""}{m.year} member</small></div>
        <div className="chips">
          <span>Membership <Pill tone={m.status === "active" ? "done" : "soon"}>{MEMBERSHIP[m.status]}</Pill></span>
          <span>{m.year} fee {m.fee_waived ? <Pill tone="later">Waived</Pill> : <Pill tone={m.dues_status === "unpaid" ? "soon" : "done"}>{DUES[m.dues_status]}</Pill>}</span>
          <span>Voting <Pill tone={m.eligible ? "done" : "overdue"}>{m.eligible ? "Can vote" : "Cannot vote"}</Pill></span>
        </div>
        {m.status === "pending" && <><p className="muted small">Your application is with the executive. You can already RSVP to meetings.</p><AlertsButton label="Notify me when I'm approved" /></>}
        {m.status === "active" && !m.fee_waived && m.dues_status === "unpaid" && <p className="muted small">Pay your membership fee to the Treasurer to vote.</p>}
      </section> : <section className="card club-card needs-you">
        <p className="kicker">Welcome</p>
        <h2>Join the Red Deer Reavers</h2>
        <p>Your account is ready. Apply for this year's membership to RSVP to meetings and vote. It takes a minute.</p>
        <div className="row-btns"><Link className="button primary" to="/membership">Apply to join</Link></div>
      </section>}
      <div className="cards">
        <article className="card club-card">
          <div className="card-head"><h2>{next.length ? "Coming up" : "Meetings"}</h2><Link to="/meetings">All meetings</Link></div>
          {club.meetingsError && <p className="error">{club.meetingsError}</p>}
          {!next.length ? <p className="muted small">Nothing is scheduled right now. Past meetings and their results are under Meetings.</p>
            : <div className="mlist">{next.map(x => <MeetingRow key={x.id} m={x} />)}</div>}
        </article>
        {(m || club.exec) && <NoticesCard limit={3} />}
      </div>
      <InstallCard compact />
    </div>
  );
}

/** "You've been nominated" for the current AGM, until it's answered. */
function NominatedBanner() {
  const club = useClub();
  const agms: Row[] = (club.meetings?.meetings || []).filter((x: Row) => x.kind === "agm");
  const agm = agms.find(x => !x.cancelled && new Date(x.starts_at).getTime() > Date.now() - 864e5) || null;
  const [x, setX] = useState<Row | null>(null);
  useEffect(() => { if (agm && club.mine) rpc("club_agm_member_view", { p_meeting: agm.id }).then(setX, () => setX(null)); }, [agm?.id, club.mine]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = x?.to_respond?.[0];
  if (!agm || !n) return null;
  return (
    <section className="card club-card nominated-box" role="status">
      <h2>You've Been Nominated</h2>
      <p>You have been nominated for {n.label} for the {agm.year} Red Deer Reavers AGM.</p>
      <Link className="button primary" to={`/meetings/${agm.id}`}>Review nomination</Link>
    </section>
  );
}

/** Follows you on every page while a ballot of yours is waiting (except on that meeting's own page, where the vote is). */
export function VoteNowBar() {
  const club = useClub();
  const { pathname } = useLocation();
  const pend: Row[] = (club.meetings?.meetings || []).filter((x: Row) => x.to_vote > 0 && pathname !== `/meetings/${x.id}`);
  // Home already leads with the same "Vote now" card.
  if (club.demo || !pend.length || pathname === "/") return null;
  const total = pend.reduce((s, x) => s + x.to_vote, 0), first = pend[0];
  return (
    <Link className="vote-now" to={`/meetings/${first.id}?vote=1`}>
      <span>{total === 1 ? "A vote is open" : `${total} votes are open`}<br /><small>{pend.length === 1 ? first.title + " · " : ""}Your ballot is not in yet</small></span>
      <span className="go">Vote now</span>
    </Link>
  );
}
