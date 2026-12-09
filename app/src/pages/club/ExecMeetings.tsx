import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ATTEND, DUES, MEMBERSHIP, NOM, RSVP, TOPIC, TZ, appLink, downloadCsvFile, isoToWall, kindLabel, officerName, rpc, share, timeText, zonedToIso, type Row } from "../../data/club";
import { Page, Pill, useAction, useToast } from "../../ui";
import { ClubGate, useClub, type Club } from "./ClubContext";
import { DeadlineLine, saveDeadlines, saveNominationsOpen, useMeeting } from "./Meeting";
import { MeetingHeader, MeetingRow, useUpcomingPast } from "./Meetings";
import { VotingAdmin, useVotes } from "./Voting";

// The executive's meeting tools: schedule meetings and votes, check people in, run the topics, nominations and votes, print the
// voting list, save the official record, change or cancel a meeting. The database decides who can do what: any current office holder
// opens these pages; only the President, Secretary or Treasurer change the meeting itself, check people in and run votes.

/** Shown when someone who isn't a current office holder opens an executive page. */
export function execBlock(club: Club) {
  const gate = ClubGate({ club });
  if (gate) return gate;
  if (!club.exec) return <p className="empty">These tools are for the club's current office holders.</p>;
  return null;
}

export function ExecMeetings() {
  const club = useClub();
  const { up, past } = useUpcomingPast();
  const [filter, setFilter] = useState<"upcoming" | "past">("upcoming");
  const [creating, setCreating] = useState(false);
  const block = execBlock(club);
  const shown = filter === "past" ? past : up;
  return (
    <Page title="Run meetings" intro="Schedule meetings and votes. Open one to check people in, put topics on the agenda, run the votes, print the voting list and save the official record."
      actions={!block && club.meetings?.can_manage && !creating ? <button className="primary" onClick={() => setCreating(true)}>+ New meeting or vote</button> : undefined}>
      {block || <>
        {creating && <MeetingForm mt={null} onClose={() => setCreating(false)} />}
        <div className="seg" role="group" aria-label="Show">
          <button type="button" aria-pressed={filter === "upcoming"} onClick={() => setFilter("upcoming")}>Upcoming ({up.length})</button>
          <button type="button" aria-pressed={filter === "past"} onClick={() => setFilter("past")}>Past ({past.length})</button>
        </div>
        {!shown.length ? <p className="empty">{filter === "past" ? "No past meetings." : "Nothing scheduled. Tap + New meeting or vote to schedule one."}</p>
          : <div className="mlist">{shown.map(m => <MeetingRow key={m.id} m={m} exec />)}</div>}
      </>}
    </Page>
  );
}

type Section = "people" | "concerns" | "nominations" | "voting" | "records" | "details";
function sectionsFor(mt: Row): [Section, string][] {
  if (mt.kind === "vote") return [["voting", "Voting"], ["records", "Records"], ["details", "Details"]];
  const s: [Section, string][] = [["people", "People and check-in"], ["concerns", "Topics"], ["voting", "Voting"], ["records", "Records"], ["details", "Details"]];
  if (mt.kind === "agm") s.splice(2, 0, ["nominations", "Nominations"]);
  return s;
}

export function ExecMeeting() {
  const { id } = useParams();
  const club = useClub();
  const toast = useToast();
  const { view: a, error, reload } = useMeeting(id);
  const mt = a?.meeting as Row | undefined;
  const votes = useVotes(mt || null);
  const [section, setSection] = useState<Section | null>(null);
  const block = execBlock(club);
  const back = <p className="muted small"><Link to="/club/meetings">‹ All meetings (executive)</Link></p>;
  if (block) return <Page title="Run a meeting">{back}{block}</Page>;
  if (error) return <Page title="Run a meeting">{back}<p className="error">{error}</p></Page>;
  if (!a || !mt) return <Page title="Run a meeting">{back}<p className="muted" aria-busy="true">Loading…</p></Page>;
  const sections = sectionsFor(mt);
  const current = sections.find(s => s[0] === section)?.[0] || sections[0][0];
  const refresh = async () => { await reload(); await club.reloadMeetings(); };
  return (
    <Page title={mt.title}>
      {back}
      <section className="card club-card no-print">
        <MeetingHeader mt={mt} forAdmin />
        <div className="row-btns">
          <Link className="button small-btn" to={`/meetings/${mt.id}`}>See it as a member</Link>
          <button type="button" className="small-btn" onClick={() => share(appLink(`/meetings/${mt.id}`), mt.title, toast)}>Share the link</button>
        </div>
        {mt.kind !== "vote" && <div className="deadlines">
          {mt.kind === "agm" && <DeadlineLine what="nominations" label="New nominations" mt={mt} exec onChange={refresh} />}
          <DeadlineLine what="topics" label="Topic submissions" mt={mt} exec onChange={refresh} />
        </div>}
      </section>
      <div className="seg no-print" role="group" aria-label="Section">
        {sections.map(([k, label]) => <button key={k} type="button" aria-pressed={current === k} onClick={() => setSection(k)}>{label}</button>)}
      </div>
      {current === "people" && <People a={a} onChange={refresh} />}
      {current === "concerns" && <TopicsAdmin a={a} />}
      {current === "nominations" && <NominationsAdmin mt={mt} />}
      {current === "voting" && <VotingAdmin meeting={mt} votes={votes.votes} reload={async () => { await votes.reload(); await club.reloadMeetings(); }} />}
      {current === "records" && <Records a={a} />}
      {current === "details" && <Details a={a} onChange={refresh} />}
    </Page>
  );
}

// ------------------------------------------------------------------ people and check-in

const PEOPLE_FILTERS: [string, string][] = [["all", "All"], ["eligible", "Voting eligible"], ["not_eligible", "Not voting eligible"], ["in_person", "In person"], ["video", "Video"],
  ["proxy", "Proxy"], ["not_attending", "Not attending"], ["none", "No response"], ["checked", "Checked in"]];

function People({ a, onChange }: { a: Row; onChange: () => Promise<void> }) {
  const run = useAction();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const mt = a.meeting, manage = !!a.can_manage;
  const load = async () => {
    try { setRows(((await rpc("club_meeting_dashboard", { p_meeting: mt.id })) || []).filter((x: Row) => x.membership_status !== "removed")); setErr(""); }
    catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { void load(); }, [mt.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="error">{err}</p>;
  if (!rows) return <p className="muted">Loading…</p>;
  const count = (f: (r: Row) => boolean) => rows.filter(f).length;
  const keep = (r: Row) => {
    if (q.trim() && !r.full_name.toLowerCase().includes(q.trim().toLowerCase())) return false;
    switch (filter) {
      case "eligible": return r.eligible;
      case "not_eligible": return !r.eligible;
      case "none": return !r.response;
      case "checked": return !!r.attendance && r.attendance !== "absent";
      case "all": return true;
      default: return r.response === filter;
    }
  };
  const tile = (n: number, label: string, f: string) => <button type="button" className="stat" aria-pressed={filter === f} onClick={() => setFilter(f)}><strong>{n}</strong><span>{label}</span></button>;
  const shown = rows.filter(keep);
  return (
    <div>
      <div className="stats">
        {tile(rows.length, "Total members", "all")}{tile(count(r => r.eligible), "Voting eligible", "eligible")}
        {tile(count(r => r.response === "in_person"), "In person", "in_person")}{tile(count(r => r.response === "video"), "Video call", "video")}
        {tile(count(r => r.response === "proxy"), "Voting by proxy", "proxy")}{tile(count(r => r.response === "not_attending"), "Not attending", "not_attending")}
        {tile(count(r => !r.response), "No response", "none")}
      </div>
      <div className="toolbar">
        <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Show">{PEOPLE_FILTERS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input type="search" placeholder="Find a member" aria-label="Find a member" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {!shown.length && <p className="empty">Nobody matches.</p>}
      {shown.map(r => (
        <div key={r.membership_id} className={r.attendance && r.attendance !== "absent" ? "arow here" : "arow"}>
          <div><b>{r.full_name}</b>{r.offices?.length > 0 && <small className="muted"> {r.offices.join(", ")}</small>}</div>
          <div className="chips">
            <Pill tone={r.membership_status === "active" ? "done" : "soon"}>{MEMBERSHIP[r.membership_status]}</Pill>
            <Pill tone={r.eligible ? "done" : "overdue"}>{r.eligible ? "Can vote" : "Cannot vote"}</Pill>
            <Pill tone={r.fee_waived && r.dues_status === "unpaid" ? "later" : r.dues_status === "unpaid" ? "soon" : "done"}>{r.fee_waived && r.dues_status === "unpaid" ? "Fee waived" : DUES[r.dues_status]}</Pill>
            {r.response ? <Pill tone="later">{RSVP[r.response as keyof typeof RSVP]}</Pill> : <Pill>No response</Pill>}
            {r.attendance && <Pill tone={r.attendance === "absent" ? "overdue" : "done"}>{ATTEND[r.attendance as keyof typeof ATTEND]}</Pill>}
          </div>
          {!r.eligible && r.reasons?.length > 0 && <div className="error small">{r.reasons.join(" · ")}</div>}
          {r.proxy_holder_name && <div className="muted small">Proxy → {r.proxy_holder_name}{r.proxy_problem ? ` (not valid: ${r.proxy_problem})` : ""}</div>}
          {r.proxies_held_names?.length > 0 && <div className="muted small">Holds {r.valid_proxies_held} valid prox{r.valid_proxies_held === 1 ? "y" : "ies"}: {r.proxies_held_names.join(", ")}</div>}
          {r.attendance && <div className="muted small">Checked by {r.attendance_recorded_by}, {timeText(r.attendance_recorded_at)}</div>}
          {manage && <div className="row-btns" role="group" aria-label={`Check in ${r.full_name}`}>
            {([["present_in_person", "In person"], ["present_video", "Video"], ["absent", "Absent"]] as const).map(([st, label]) =>
              <button key={st} type="button" className={r.attendance === st ? "primary small-btn" : "small-btn"} aria-pressed={r.attendance === st} aria-label={`${ATTEND[st]}: ${r.full_name}`}
                onClick={async () => { if (await run(() => rpc("set_club_meeting_attendance", { p_meeting: mt.id, p_membership: r.membership_id, p_status: st }), `${r.full_name}: ${ATTEND[st]}.`)) await load(); }}>{label}</button>)}
          </div>}
        </div>))}
      {manage && <VideoForm mt={mt} onChange={onChange} />}
    </div>
  );
}

function VideoForm({ mt, onChange }: { mt: Row; onChange: () => Promise<void> }) {
  const run = useAction();
  const [link, setLink] = useState("");
  const [details, setDetails] = useState("");
  useEffect(() => { rpc("club_meeting_admin_info", { p_meeting: mt.id }).then(d => { setLink(d?.video_link || ""); setDetails(d?.video_details || ""); }, () => undefined); }, [mt.id]);
  return (
    <section className="card club-card form">
      <h3>{mt.kind === "leadership" ? "Meeting link or shared notes" : "Video meeting link"}</h3>
      <p className="muted small">Shown only to signed-in Reavers members.</p>
      <label><span>Link</span><input inputMode="url" placeholder="https://…" value={link} onChange={e => setLink(e.target.value)} /></label>
      <label><span>Details</span><input maxLength={500} placeholder="Passcode or dial-in (optional)" value={details} onChange={e => setDetails(e.target.value)} /></label>
      <div className="row-btns"><button className="primary" type="button" onClick={async () => { if (await run(() => rpc("set_club_meeting_video", { p_meeting: mt.id, p_link: link.trim() || null, p_details: details.trim() || null }), "Video link saved.")) await onChange(); }}>Save link</button></div>
    </section>
  );
}

// ------------------------------------------------------------------ topics

function TopicsAdmin({ a }: { a: Row }) {
  const run = useAction();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const mt = a.meeting, manage = !!a.can_manage;
  const load = async () => { try { setRows(await rpc("club_agm_topics_admin", { p_meeting: mt.id }) || []); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { void load(); }, [mt.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="error">{err}</p>;
  if (!rows) return <p className="muted">Loading…</p>;
  if (!rows.length) return <p className="empty">No topics submitted yet. Members submit them from the meeting page under "Something you want discussed?".</p>;
  const when = (t: Row) => new Date(t.status_changed_at || t.updated_at || t.created_at).getTime();
  const match = (t: Row) => !q.trim() || `${t.subject} ${t.details} ${t.member_name}`.toLowerCase().includes(q.trim().toLowerCase());
  const groups: [string, string, string | null, (x: Row, y: Row) => number][] = [
    ["on_agenda", "On the agenda", "In this order on the members' agenda. Tap Addressed as each one is dealt with.", (x, y) => when(x) - when(y)],
    ["submitted", "Waiting for a decision", "New from members. Add to the agenda, or mark addressed if it was handled another way.", (x, y) => +new Date(y.created_at) - +new Date(x.created_at)],
    ["addressed", "Addressed", null, (x, y) => when(y) - when(x)],
    ["withdrawn", "Withdrawn by the member", null, (x, y) => when(y) - when(x)]];
  const ACTS: Record<string, [string, string, boolean][]> = {
    submitted: [["on_agenda", "Add to agenda", true], ["addressed", "Addressed", false]],
    on_agenda: [["addressed", "Addressed", true], ["submitted", "Take off the agenda", false]],
    addressed: [["on_agenda", "Back on the agenda", false]], withdrawn: []
  };
  const setStatus = async (t: Row, st: string) => { if (await run(() => rpc("set_club_agm_topic_status", { p_topic: t.topic_id, p_status: st }), `"${t.subject}": ${TOPIC[st]}.`)) await load(); };
  let any = false;
  return (
    <div>
      {rows.length > 5 && <div className="toolbar"><input type="search" placeholder="Find a topic" aria-label="Find a topic" value={q} onChange={e => setQ(e.target.value)} /></div>}
      {groups.map(([st, title, about, sort]) => {
        const list = rows.filter(t => t.status === st).filter(match).sort(sort);
        if (!list.length) return null;
        any = true;
        const items = list.map((t, n) => (
          <div key={t.topic_id} className="arow">
            <div><b>{st === "on_agenda" ? `${n + 1}. ` : ""}{t.subject}</b> <small className="muted">{t.member_name} · {timeText(t.created_at)}{t.edited ? ` · edited ${timeText(t.updated_at)}` : ""}</small></div>
            {(t.details || "").length > 280 ? <details><summary>Read the details</summary><div className="pre">{t.details}</div></details> : <div className="pre">{t.details}</div>}
            {manage && (ACTS[t.status] || []).length > 0 && <div className="row-btns">{ACTS[t.status].map(([to, label, main]) => <button key={to} type="button" className={main ? "primary small-btn" : "small-btn"} onClick={() => void setStatus(t, to)}>{label}</button>)}</div>}
            {t.status === "withdrawn" && <div className="muted small">The member withdrew this topic.</div>}
          </div>));
        return (
          <section key={st} className="card club-card">
            <h3>{title} <span className="muted">({list.length})</span></h3>
            {about && <p className="muted small">{about}</p>}
            {st === "addressed" || st === "withdrawn" ? <details open={st === "addressed" && list.length <= 3}><summary>Show or hide these {list.length}</summary>{items}</details> : items}
          </section>);
      })}
      {!any && <p className="empty">No topics match.</p>}
      {!manage && <p className="muted small">Only the President, Secretary or Treasurer change a topic's status.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ nominations

function NominationsAdmin({ mt }: { mt: Row }) {
  const [data, setData] = useState<Row | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { rpc("club_agm_nominations_admin", { p_meeting: mt.id }).then(setData, e => setErr((e as Error).message)); }, [mt.id]);
  if (err) return <p className="error">{err}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div>
      <p className="muted small">Nominations prepare the candidate list. They never change who holds an office: that is decided by the vote at the AGM.</p>
      {(data.offices || []).map((o: Row) => {
        const n = (st: string) => o.nominations.filter((x: Row) => x.status === st).length;
        return (
          <section key={o.office} className="card club-card">
            <h3>{o.label}</h3>
            <div>Current officer: <b>{officerName(o.office, o.current_officer)}</b></div>
            <div className="muted small">Accepted {n("accepted")} · Awaiting acceptance {n("awaiting_acceptance")} · Declined {n("declined")} · Withdrawn {n("withdrawn")}</div>
            {!o.nominations.length && <p className="muted small">No nominations yet.</p>}
            {o.nominations.map((x: Row, i: number) => (
              <div key={i} className="arow">
                <div><b>{x.nominee}</b></div>
                <div className="chips"><Pill tone={x.status === "accepted" ? "done" : x.status === "awaiting_acceptance" ? "soon" : x.status === "declined" ? "overdue" : ""}>{NOM[x.status]}</Pill><Pill tone="later">{x.self_nominated ? "Self nomination" : "Member nomination"}</Pill></div>
                {x.nominated_by?.length > 0 && <div className="muted small">Nominated by {x.nominated_by.join(", ")}</div>}
                <div className="muted small">{timeText(x.created_at)}{x.responded_at && x.status !== "awaiting_acceptance" ? ` · answered ${timeText(x.responded_at)}` : ""}</div>
              </div>))}
          </section>);
      })}
    </div>
  );
}

// ------------------------------------------------------------------ records: the printable voting list, CSV, the official record, proxies

function Records({ a }: { a: Row }) {
  const run = useAction();
  const mt = a.meeting;
  const [data, setData] = useState<{ members: Row[]; proxies: Row[]; records: Row[] } | null>(null);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState("");
  const load = async () => {
    try {
      const [members, proxies, records] = await Promise.all([
        rpc("club_meeting_dashboard", { p_meeting: mt.id }), rpc("club_meeting_proxy_list", { p_meeting: mt.id }),
        rpc("club_meeting_records", { p_meeting: mt.id }).catch(() => [])]);
      setData({ members: members || [], proxies: proxies || [], records: records || [] });
    } catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { void load(); }, [mt.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="error">{err}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const rec = data.records.find(r => String(r.id) === pick);
  const csv = () => downloadCsvFile(`reavers-${mt.kind}-${mt.year || "meeting"}.csv`, ["Member", "Membership", "Fee", "Can vote", "Why not", "Response", "Proxy holder", "Checked in", "Valid proxies held"],
    data.members.filter(m => m.membership_status !== "removed").sort((x, y) => x.full_name.localeCompare(y.full_name)).map(m =>
      [m.full_name, MEMBERSHIP[m.membership_status] || m.membership_status, m.dues_status ? DUES[m.dues_status] || m.dues_status : "", m.eligible ? "yes" : "no", (m.reasons || []).join("; "),
        m.response ? RSVP[m.response as keyof typeof RSVP] : "", m.proxy_holder_name || "", m.attendance ? ATTEND[m.attendance as keyof typeof ATTEND] : "", m.valid_proxies_held || 0]));
  return (
    <div>
      <h3>{mt.kind === "vote" ? "Voting list and official record" : "Voting list, check-in and official record"}</h3>
      <div className="row-btns no-print">
        <button type="button" onClick={() => window.print()}>Print</button>
        <button type="button" onClick={csv}>Download CSV</button>
        {a.can_manage && <button type="button" className="primary" onClick={async () => {
          if (!window.confirm("Save the official record now? It keeps a frozen copy of this list that later changes cannot alter.")) return;
          if (await run(() => rpc("record_club_meeting_snapshot", { p_meeting: mt.id }), "Official record saved.")) await load();
        }}>Save official record</button>}
      </div>
      {data.records.length > 0 && <label className="no-print form-inline"><span>Which list</span>
        <select value={pick} onChange={e => setPick(e.target.value)}><option value="">Live list (now)</option>
          {data.records.map(r => <option key={r.id} value={String(r.id)}>Saved record: {timeText(r.recorded_at)} by {r.recorded_by_name}</option>)}</select></label>}
      {rec ? <VotingList mt={mt} members={rec.snapshot.members} proxies={rec.snapshot.proxies} note={`Saved official record, ${timeText(rec.recorded_at)}, by ${rec.recorded_by_name}`} />
        : <VotingList mt={mt} members={data.members} proxies={data.proxies} note={`Live list printed ${timeText(new Date().toISOString())}`} />}
      {mt.kind !== "vote" && <Proxies proxies={data.proxies} />}
    </div>
  );
}

function VotingList({ mt, members, proxies, note }: { mt: Row; members: Row[]; proxies: Row[]; note: string }) {
  const live = members.filter(m => m.membership_status !== "removed");
  const byName = (x: Row, y: Row) => x.full_name.localeCompare(y.full_name);
  const eligible = live.filter(m => m.eligible).sort(byName), notEligible = live.filter(m => !m.eligible).sort(byName);
  const present = (s: string) => live.filter(m => m.attendance === s).sort(byName);
  const valid = proxies.filter(p => p.status === "active" && p.valid);
  const list = (rows: Row[], fn: (m: Row) => string) => rows.length ? <ol>{rows.map((m, i) => <li key={i}>{fn(m)}</li>)}</ol> : <p className="muted small">None.</p>;
  return (
    <div className="print-list card club-card">
      <h2>Red Deer Reavers {mt.kind === "agm" ? `${mt.year} AGM` : mt.title}: voting list</h2>
      <p className="muted small">{mt.local_date}, {mt.local_time} · {note}</p>
      <p><b>{eligible.length}</b> eligible voters · {present("present_in_person").length + present("present_video").length} present · {valid.length} valid proxies</p>
      <h3>Eligible voters</h3>
      {list(eligible, m => `${m.full_name} — ${m.attendance ? ATTEND[m.attendance as keyof typeof ATTEND] : "not checked in"}${m.valid_proxies_held ? ` · holds ${m.valid_proxies_held} valid prox${m.valid_proxies_held === 1 ? "y" : "ies"}` : ""}`)}
      <h3>Present in person</h3>{list(present("present_in_person"), m => m.full_name + (m.eligible ? "" : " (not eligible to vote)"))}
      <h3>Present by video</h3>{list(present("present_video"), m => m.full_name + (m.eligible ? "" : " (not eligible to vote)"))}
      <h3>Valid proxies</h3>{list([...valid].sort((x, y) => x.holder_name.localeCompare(y.holder_name)), p => `${p.holder_name} holds the proxy of ${p.grantor_name}`)}
      <h3>Not eligible to vote</h3>
      {notEligible.length ? <ul>{notEligible.map((m, i) => <li key={i}><b>{m.full_name}</b> <span className="muted">{(m.reasons || []).join(" · ")}</span></li>)}</ul> : <p className="muted small">None.</p>}
      <h3>No response</h3>{list(live.filter(m => !m.response).sort(byName), m => m.full_name)}
    </div>
  );
}

function Proxies({ proxies }: { proxies: Row[] }) {
  const active = proxies.filter(p => p.status === "active"), ended = proxies.filter(p => p.status !== "active");
  const byHolder: Record<string, { eligible: boolean; valid: number; all: Row[] }> = {};
  active.forEach(p => { (byHolder[p.holder_name] ||= { eligible: p.holder_eligible, valid: 0, all: [] }).all.push(p); if (p.valid) byHolder[p.holder_name].valid++; });
  const holders = Object.keys(byHolder).sort();
  return (
    <section className="card club-card no-print">
      <h3>Proxies</h3>
      <p className="muted small">Documented proxy authority only. Nothing here casts or counts a vote. A proxy is valid when both members are eligible to vote and the holder has not given away their own vote.</p>
      {!holders.length && <p>No proxies yet.</p>}
      {holders.map(n => (
        <div key={n} className="arow"><div><b>{n}</b></div>
          <div className="muted small">Own vote: {byHolder[n].eligible ? "eligible" : "NOT eligible"} · Proxy authority held: {byHolder[n].valid} valid</div>
          <ul>{byHolder[n].all.map((p, i) => <li key={i}>From {p.grantor_name} — <Pill tone={p.valid ? "done" : "overdue"}>{p.valid ? "Valid" : "Not valid"}</Pill>{p.problem ? ` ${p.problem}` : ""} <small className="muted">· authorized {timeText(p.authorized_at || p.created_at)}</small></li>)}</ul>
        </div>))}
      {ended.length > 0 && <><h4>Changed or cancelled</h4><ul>{ended.map((p, i) => <li key={i}>{p.grantor_name} → {p.holder_name}: {p.status}{p.end_reason ? ` (${p.end_reason})` : ""}, {timeText(p.ended_at)}</li>)}</ul></>}
    </section>
  );
}

// ------------------------------------------------------------------ details: change the meeting, the invite list, cancel or restore

function Details({ a, onChange }: { a: Row; onChange: () => Promise<void> }) {
  const run = useAction();
  const mt = a.meeting;
  if (!a.can_manage) return (
    <div>
      {mt.kind !== "vote" && <DeadlinesForm mt={mt} onChange={onChange} />}
      <p className="muted small">Only the President, Secretary or Treasurer can change the meeting itself (title, time, place, invite list, cancelling).</p>
    </div>);
  return (
    <div>
      <MeetingForm mt={mt} onClose={() => void onChange()} />
      {mt.invite_only && <InviteePicker mt={mt} onChange={onChange} />}
      <section className="card club-card">
        <h3>{mt.cancelled ? "Cancelled" : "Cancelling"}</h3>
        <p className="muted small">{mt.cancelled ? "This meeting is shown as cancelled. Its RSVPs, topics, questions and ballots are kept." : "A cancelled meeting stays in the list, marked cancelled, with everything recorded so far. Close any open vote first."}</p>
        <button type="button" className={mt.cancelled ? "" : "danger"} onClick={async () => {
          if (!mt.cancelled && !window.confirm(`Cancel "${mt.title}"? Members will see it as cancelled. Nothing is deleted and you can restore it.`)) return;
          if (await run(() => rpc("cancel_club_meeting", { p_meeting: mt.id, p_cancelled: !mt.cancelled }), mt.cancelled ? "Meeting restored." : "Meeting cancelled.")) await onChange();
        }}>{mt.cancelled ? "Restore this meeting" : "Cancel this meeting"}</button>
      </section>
    </div>
  );
}

/** Every executive can set when submissions close, even one who can't change the meeting itself. */
function DeadlinesForm({ mt, onChange }: { mt: Row; onChange: () => Promise<void> }) {
  const run = useAction();
  const [nomOpen, setNomOpen] = useState(mt.nominations_open_at ? isoToWall(mt.nominations_open_at, TZ) : "");
  const [nom, setNom] = useState(mt.nominations_close_set ? isoToWall(mt.nominations_close_at, TZ) : "");
  const [top, setTop] = useState(mt.topics_close_set ? isoToWall(mt.topics_close_at, TZ) : "");
  const [err, setErr] = useState("");
  async function save() {
    setErr("");
    const agm = mt.kind === "agm";
    const nc = agm && nom ? zonedToIso(nom) : null; if (agm && nom && !nc) { setErr("Check when nominations close."); return; }
    const tc = top ? zonedToIso(top) : null; if (top && !tc) { setErr("Check when topic submissions close."); return; }
    const no = agm && nomOpen ? zonedToIso(nomOpen) : null; if (agm && nomOpen && !no) { setErr("Check when nominations open."); return; }
    if (await run(async () => { await saveDeadlines(mt.id, nc, tc); if (agm) await saveNominationsOpen(mt.id, no); }, "Saved.")) await onChange();
  }
  return (
    <section className="card club-card form">
      <h3>When submissions close</h3>
      <p className="muted small">Red Deer time. Leave a field empty and it closes when the meeting starts.</p>
      {mt.kind === "agm" && <label><span>New nominations open</span><input type="datetime-local" value={nomOpen} onChange={e => setNomOpen(e.target.value)} /></label>}
      {mt.kind === "agm" && <label><span>New nominations close (otherwise 24 hours after they open)</span><input type="datetime-local" value={nom} onChange={e => setNom(e.target.value)} /></label>}
      <label><span>Topic submissions close</span><input type="datetime-local" value={top} onChange={e => setTop(e.target.value)} /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row-btns"><button className="primary" type="button" onClick={() => void save()}>Save</button></div>
    </section>
  );
}

/** Schedule a new meeting or vote (mt null), or change one. */
function MeetingForm({ mt, onClose }: { mt: Row | null; onClose: () => void }) {
  const club = useClub();
  const toast = useToast();
  const navigate = useNavigate();
  const isNew = !mt;
  const [kind, setKind] = useState<string>(mt?.kind || "general");
  const [title, setTitle] = useState<string>(mt?.title || "");
  const [start, setStart] = useState(mt ? isoToWall(mt.starts_at) : "");
  const [end, setEnd] = useState(mt?.ends_at ? isoToWall(mt.ends_at) : "");
  const [location, setLocation] = useState<string>(mt?.location || "");
  const [details, setDetails] = useState<string>(mt?.details || "");
  const [invite, setInvite] = useState<boolean>(mt ? !!mt.invite_only : false);
  const [touchedInvite, setTouchedInvite] = useState(false);
  const [nomOpen, setNomOpen] = useState(mt?.nominations_open_at ? isoToWall(mt.nominations_open_at) : "");
  const [nomClose, setNomClose] = useState(mt?.nominations_close_set ? isoToWall(mt.nominations_close_at) : "");
  const [topClose, setTopClose] = useState(mt?.topics_close_set ? isoToWall(mt.topics_close_at) : "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const k = isNew ? kind : mt.kind;
  async function save() {
    setErr("");
    if (title.trim().length < 3) { setErr("Give the meeting a short title."); return; }
    const s = zonedToIso(start); if (!s) { setErr("Choose the date and time."); return; }
    const e = end ? zonedToIso(end) : null; if (end && !e) { setErr("Check the end time."); return; }
    if (e && e <= s) { setErr("The end must come after the start."); return; }
    const nc = k === "agm" && nomClose ? zonedToIso(nomClose) : null; if (k === "agm" && nomClose && !nc) { setErr("Check when nominations close."); return; }
    const tc = k !== "vote" && topClose ? zonedToIso(topClose) : null; if (k !== "vote" && topClose && !tc) { setErr("Check when topics close."); return; }
    const no = k === "agm" && nomOpen ? zonedToIso(nomOpen) : null; if (k === "agm" && nomOpen && !no) { setErr("Check when nominations open."); return; }
    const hadDeadlines = mt ? !!mt.nominations_close_set || !!mt.topics_close_set : false, hadOpen = mt ? !!mt.nominations_open_at : false;
    setBusy(true);
    try {
      const args = { p_title: title.trim(), p_starts_at: s, p_timezone: TZ, p_location: location.trim() || null, p_details: details.trim() || null, p_invite_only: invite, p_ends_at: e };
      const id: string = isNew ? await rpc("create_club_meeting", { p_team: club.team?.id, p_kind: kind, ...args }) : (await rpc("update_club_meeting", { p_meeting: mt.id, ...args }), mt.id);
      if (nc || tc || hadDeadlines) await saveDeadlines(id, nc, tc);
      if (no || hadOpen) await saveNominationsOpen(id, no);
      await club.reloadMeetings();
      if (isNew) { toast(`Scheduled. Members see it under Meetings${invite ? " once you invite them" : ""}.`); navigate(`/club/meetings/${id}`); }
      else { toast("Meeting updated."); onClose(); }
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <section className="card club-card form">
      <h3>{isNew ? "Schedule a meeting or a vote" : "Change this meeting"}</h3>
      {isNew ? <label><span>Kind</span>
        <select value={kind} onChange={e => { setKind(e.target.value); if (!touchedInvite) setInvite(e.target.value === "leadership"); }}>
          <option value="general">General meeting</option><option value="agm">Annual General Meeting</option>
          <option value="leadership">Leadership meeting (invited members)</option><option value="vote">Vote (no gathering: a question members answer on their phones)</option>
        </select></label> : <p className="muted small">{kindLabel(mt)}. The kind cannot change.</p>}
      <label><span>Title</span><input maxLength={120} placeholder="e.g. November general meeting" value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label><span>Starts (Red Deer time)</span><input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></label>
      <label><span>{k === "vote" ? "Voting closes (optional)" : "Ends (optional)"}</span><input type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} /></label>
      {k === "agm" && <label><span>New nominations open (optional: otherwise as soon as the meeting exists)</span><input type="datetime-local" value={nomOpen} onChange={e => setNomOpen(e.target.value)} /></label>}
      {k === "agm" && <label><span>New nominations close (optional: otherwise 24 hours after they open, or when the meeting starts)</span><input type="datetime-local" value={nomClose} onChange={e => setNomClose(e.target.value)} /></label>}
      {k !== "vote" && <label><span>Topic submissions close (optional: otherwise when the meeting starts)</span><input type="datetime-local" value={topClose} onChange={e => setTopClose(e.target.value)} /></label>}
      <label><span>Location</span><input maxLength={200} placeholder="Where (optional)" value={location} onChange={e => setLocation(e.target.value)} /></label>
      <label><span>Details</span><textarea maxLength={4000} rows={4} placeholder="What the meeting is about, the agenda, anything members should bring (optional)" value={details} onChange={e => setDetails(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={invite} onChange={e => { setInvite(e.target.checked); setTouchedInvite(true); }} /><span>Invited members only (nobody else sees this meeting)</span></label>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row-btns"><button className="primary" type="button" disabled={busy} onClick={() => void save()}>{isNew ? "Schedule it" : "Save changes"}</button>
        {isNew && <button type="button" onClick={onClose}>Cancel</button>}</div>
    </section>
  );
}

function InviteePicker({ mt, onChange }: { mt: Row; onChange: () => Promise<void> }) {
  const club = useClub();
  const run = useAction();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");
  useEffect(() => {
    Promise.all([rpc("club_member_roster", { p_team: club.team?.id, p_year: club.overview?.current_year }), rpc("club_meeting_invitee_ids", { p_meeting: mt.id })]).then(([roster, ids]) => {
      setRows((roster || []).filter((r: Row) => r.status !== "removed").sort((x: Row, y: Row) => x.full_name.localeCompare(y.full_name)));
      setPicked(new Set(ids || []));
    }, e => setErr((e as Error).message));
  }, [club.team?.id, club.overview?.current_year, mt.id]);
  return (
    <section className="card club-card">
      <h3>Who is invited</h3>
      <p className="muted small">Only ticked members (and the executive) see this meeting.</p>
      {err && <p className="error">{err}</p>}
      {!rows ? <p className="muted">Loading members…</p> : <div className="invitee-pick">
        {rows.map(r => <label key={r.membership_id} className="check"><input type="checkbox" checked={picked.has(r.membership_id)} onChange={e => {
          const next = new Set(picked); if (e.target.checked) next.add(r.membership_id); else next.delete(r.membership_id); setPicked(next);
        }} /><span>{r.full_name}{r.offices?.length > 0 && <span className="muted small"> · {r.offices.join(", ")}</span>}{r.status !== "active" && <span className="muted small"> · {MEMBERSHIP[r.status]}</span>}</span></label>)}
      </div>}
      <div className="row-btns"><button className="primary" type="button" disabled={!rows} onClick={async () => {
        const ids = [...picked];
        if (await run(() => rpc("set_club_meeting_invitees", { p_meeting: mt.id, p_memberships: ids }), `${ids.length} member${ids.length === 1 ? "" : "s"} invited.`)) await onChange();
      }}>Save the invite list</button></div>
    </section>
  );
}
