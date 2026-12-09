import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { KIND_SHORT, RSVP_DONE, appLink, calendarLinks, isUpcoming, kindLabel, oldLinkTarget, share, whenShort, type Row } from "../../data/club";
import { Page, Pill, useToast } from "../../ui";
import { ClubGate, useClub } from "./ClubContext";

/** One meeting in a list: title, when and where, and what it needs from you. */
export function MeetingRow({ m, exec }: { m: Row; exec?: boolean }) {
  const live = !m.cancelled && m.started && isUpcoming(m);
  return (
    <Link to={exec ? `/club/meetings/${m.id}` : `/meetings/${m.id}`} className={`meeting-row${live ? " live" : ""}${m.cancelled ? " cancelled" : ""}`}>
      <div>
        <div className="mr-title">{m.title}</div>
        <div className="muted small">{whenShort(m)}{m.location ? ` · ${m.location}` : ""}</div>
      </div>
      <span className="mr-go" aria-hidden="true">›</span>
      <div className="chips">
        <Pill>{KIND_SHORT[m.kind] || "Meeting"}</Pill>
        {m.cancelled ? <Pill tone="overdue">Cancelled</Pill> : live ? <Pill tone="live">{m.kind === "vote" ? "Open now" : "Underway"}</Pill> : null}
        {m.to_vote > 0 ? <Pill tone="live">{m.to_vote === 1 ? "Your vote is needed" : `${m.to_vote} votes need you`}</Pill>
          : m.open_questions > 0 ? <Pill tone="done">{m.open_questions === 1 ? "1 vote open" : `${m.open_questions} votes open`}</Pill> : null}
        {m.kind !== "vote" && m.is_member && !m.cancelled && isUpcoming(m) && !m.started && (m.my_rsvp ? <Pill tone="later">{RSVP_DONE[m.my_rsvp as keyof typeof RSVP_DONE]}</Pill> : <Pill tone="soon">RSVP needed</Pill>)}
        {m.my_attendance && m.my_attendance !== "absent" && <Pill tone="done">Checked in</Pill>}
        {m.invite_only && <Pill>{exec && m.invitee_count != null ? `${m.invitee_count} invited` : "Invited only"}</Pill>}
        {exec && m.closed_questions > 0 && <Pill>{m.closed_questions} result{m.closed_questions === 1 ? "" : "s"}</Pill>}
      </div>
    </Link>
  );
}

export function useUpcomingPast() {
  const club = useClub();
  const rows: Row[] = club.meetings?.meetings || [];
  return { rows, up: rows.filter(m => isUpcoming(m)), past: rows.filter(m => !isUpcoming(m)).reverse() };
}

export function Meetings() {
  const club = useClub();
  const { up, past } = useUpcomingPast();
  const [filter, setFilter] = useState<"upcoming" | "past">("upcoming");
  const gate = ClubGate({ club });
  const shown = filter === "past" ? past : up;
  return (
    <Page title="Meetings" intro="Every club meeting and vote: RSVP, read the agenda, raise a topic and vote. Results stay on each meeting's page."
      actions={club.exec ? <Link className="button" to="/club/meetings">Run meetings (executive)</Link> : undefined}>
      {gate || <>
        {club.meetingsError && <p className="error">{club.meetingsError}</p>}
        {!club.mine && <p className="muted">Members RSVP, raise topics and vote here. <Link to="/membership">Join the Red Deer Reavers</Link> first: it takes a minute.</p>}
        <div className="seg" role="group" aria-label="Show">
          <button type="button" aria-pressed={filter === "upcoming"} onClick={() => setFilter("upcoming")}>Upcoming ({up.length})</button>
          <button type="button" aria-pressed={filter === "past"} onClick={() => setFilter("past")}>Past ({past.length})</button>
        </div>
        {!shown.length ? <p className="empty">{filter === "past" ? "No past meetings yet." : "Nothing is scheduled right now. The executive posts meetings and votes here."}</p>
          : <div className="mlist">{shown.map(m => <MeetingRow key={m.id} m={m} />)}</div>}
      </>}
    </Page>
  );
}

/** The meeting's title block: kind, when, where, countdown, calendar and share buttons. */
export function MeetingHeader({ mt, forAdmin }: { mt: Row; forAdmin?: boolean }) {
  // The page heading already carries the title.
  const toast = useToast();
  const whenLine = `${mt.local_time}${mt.local_end_time && mt.local_end_date === mt.local_date ? " to " + mt.local_end_time : ""} (${mt.timezone === "America/Edmonton" ? "Mountain time, Red Deer" : mt.timezone})`;
  const page = appLink(`/meetings/${mt.id}`);
  const cal = calendarLinks(mt, page);
  return (
    <div className="meeting-head">
      <div className="kicker">{kindLabel(mt)}{mt.invite_only ? " · invited members only" : ""}</div>
      {mt.cancelled && <p className="note bad"><b>Cancelled. </b>This meeting is not going ahead; its records are kept.</p>}
      <div className="meeting-when">{mt.local_date}</div>
      <div className="meeting-when">{whenLine}</div>
      {mt.kind === "vote" && mt.local_end_date && mt.local_end_date !== mt.local_date && <div className="muted small">Closes {mt.local_end_date} at {mt.local_end_time}</div>}
      {mt.location && <div className="muted small">Location: {mt.location}</div>}
      {!mt.cancelled && <Countdown mt={mt} />}
      {!forAdmin && !mt.cancelled && (
        <div className="row-btns">
          <a className="button small-btn" href={cal.ics} download={`reavers-${mt.kind}-${mt.year || "meeting"}.ics`}>Add to calendar</a>
          <a className="button small-btn" href={cal.google} target="_blank" rel="noopener noreferrer">Google Calendar</a>
          {mt.location && <a className="button small-btn" href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(mt.location)} target="_blank" rel="noopener noreferrer">Map</a>}
          <button type="button" className="small-btn" onClick={() => share(page, mt.title, toast)}>Share link</button>
        </div>)}
    </div>
  );
}

function Countdown({ mt }: { mt: Row }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t); }, []);
  const ms = new Date(mt.starts_at).getTime() - Date.now(), endMs = mt.ends_at ? new Date(mt.ends_at).getTime() - Date.now() : null;
  if (mt.started || ms <= 0) {
    if (endMs != null) return endMs > 0 ? <div className="countdown live">{mt.kind === "vote" ? "Open now" : "Underway now"}</div> : null;
    return ms > -6 * 3600e3 ? <div className="countdown live">Underway now</div> : null;
  }
  const d = Math.floor(ms / 864e5), hr = Math.floor((ms % 864e5) / 36e5), mn = Math.floor((ms % 36e5) / 6e4);
  return <div className="countdown">{d >= 1 ? `In ${d} day${d === 1 ? "" : "s"}${hr ? ` ${hr} h` : ""}` : hr >= 1 ? `In ${hr} h ${mn} min` : `In ${mn} min`}</div>;
}

/** Old members-area links (members.html?view=…) arrive here and are sent to the matching page. */
export function OldLink() {
  const club = useClub();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  useEffect(() => {
    const view = params.get("view") || "";
    const needsList = ["agm", "leadership", "agm-admin", "proxies", "print"].includes(view);
    if (club.demo || club.error || !needsList || club.meetings) navigate(oldLinkTarget(params, club.meetings?.meetings || null), { replace: true });
  }, [club.demo, club.error, club.meetings, navigate, params]);
  return <p className="muted" aria-busy="true">Opening…</p>;
}
