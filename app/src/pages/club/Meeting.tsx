import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ATTEND, MEMBERSHIP, NOM, OFFICE, RSVP, RSVP_DONE, TOPIC, dateText, isUpcoming, money, officerName, rpc, words, type Row, type Rsvp } from "../../data/club";
import { Page, Pill, useAction } from "../../ui";
import { ClubGate, useClub } from "./ClubContext";
import { MeetingHeader } from "./Meetings";
import { ResultsPanel, VotingPanel, useVotes } from "./Voting";

/** club_meeting_view for one meeting, and (for members, at gatherings) its topics and nominations (club_agm_member_view). */
export function useMeeting(id: string | undefined) {
  const [view, setView] = useState<Row | null>(null);
  const [agmx, setAgmx] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [agmxError, setAgmxError] = useState("");
  const reload = useCallback(async () => {
    if (!id) return;
    try {
      const v = await rpc("club_meeting_view", { p_meeting: id }, "Could not open this meeting.");
      setView(v); setError("");
      if (v?.meeting && v.meeting.kind !== "vote" && v.membership) {
        try { setAgmx(await rpc("club_agm_member_view", { p_meeting: id })); setAgmxError(""); }
        catch (e) { setAgmx(null); setAgmxError((e as Error).message); }
      }
    } catch (e) { setError((e as Error).message); setView(null); }
  }, [id]);
  useEffect(() => { setView(null); setAgmx(null); setError(""); void reload(); }, [reload]);
  const reloadAgmx = useCallback(async () => {
    if (!id) return;
    try { setAgmx(await rpc("club_agm_member_view", { p_meeting: id })); setAgmxError(""); } catch (e) { setAgmxError((e as Error).message); }
  }, [id]);
  return { view, agmx, error, agmxError, reload, reloadAgmx };
}

export function Meeting() {
  const { id } = useParams();
  const club = useClub();
  const { view: a, agmx, error, agmxError, reload, reloadAgmx } = useMeeting(id);
  const mt = a?.meeting as Row | undefined;
  const { votes, error: votesError, reload: reloadVotes } = useVotes(mt || null);
  const refresh = useCallback(async () => { await Promise.all([reload(), reloadVotes(), club.reloadMeetings()]); }, [reload, reloadVotes, club]);
  useEffect(() => {
    // Opened from a "Vote now" button: bring the open question into view once it's there.
    if (votes && window.location.hash.includes("vote=1")) document.getElementById("vote-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [votes]);
  const gate = ClubGate({ club });
  const back = <p className="muted small"><Link to="/meetings">‹ All meetings</Link></p>;
  if (gate) return <Page title="Meeting">{back}{gate}</Page>;
  if (error) return <Page title="Meeting">{back}<section className="card"><h2>This meeting could not be opened</h2><p className="error">{error}</p></section></Page>;
  if (!a || !mt) return <Page title="Meeting">{back}<p className="muted" aria-busy="true">Loading…</p></Page>;
  const member = a.membership as Row | null;
  const takingPart = member && member.status !== "removed";
  return (
    <Page title={mt.title}>
      {back}
      <section className="card club-card">
        <MeetingHeader mt={mt} />
        {a.can_view_admin && <div className="row-btns"><Link className="button small-btn" to={`/club/meetings/${mt.id}`}>Run this meeting (executive)</Link></div>}
        {mt.details && <p className="pre">{mt.details}</p>}
        {!member ? <>
          <p>Only Red Deer Reavers members can RSVP and vote. Join first: it takes a minute.</p>
          <Link className="button primary" to="/membership">Join the Red Deer Reavers</Link>
        </> : member.status === "removed" ? <p>Your membership was removed. Ask the club executive.</p> : <>
          <dl className="facts">
            <dt>Membership</dt><dd>{MEMBERSHIP[member.status]}</dd>
            <dt>Voting</dt><dd><b className={a.eligible ? "ok-text" : "error"}>{a.eligible ? "ELIGIBLE TO VOTE" : "NOT CURRENTLY ELIGIBLE TO VOTE"}</b>
              {!a.eligible && (a.reasons || []).length > 0 && <div className="muted small">{a.reasons.join(" · ")}</div>}</dd>
          </dl>
          {a.my_attendance && a.my_attendance !== "absent" && <p className="muted small">Checked in: {ATTEND[a.my_attendance as keyof typeof ATTEND]}.</p>}
          {mt.kind !== "vote" && !mt.cancelled && <RsvpBlock a={a} onSaved={refresh} />}
          {a.video?.link && (mt.kind === "leadership" || mt.kind === "vote") && <div className="note"><b>{mt.kind === "leadership" ? "Meeting link / shared notes: " : "Link: "}</b><a href={a.video.link} target="_blank" rel="noopener noreferrer">{a.video.details || a.video.link}</a></div>}
        </>}
      </section>
      <VotingPanel meeting={mt} votes={votes} error={votesError} onVoted={() => { void reloadVotes(); void club.reloadMeetings(); }} upcoming={isUpcoming(mt)} />
      {mt.invite_only && (a.attendees || []).length > 0 && <AttendeesCard a={a} onChange={reload} />}
      {(a.agenda || []).length > 0 && <section className="card club-card"><h3>Agenda</h3>
        {a.agenda.map((t: Row, i: number) => <div key={i} className="arow"><div><b>{t.subject}</b>{t.status === "addressed" && <span className="muted small"> · Addressed</span>}</div>{t.details && <div className="pre small">{t.details}</div>}</div>)}
      </section>}
      {takingPart && mt.kind !== "vote" && !mt.cancelled && <>
        {agmxError && <p className="error" role="alert">{agmxError}</p>}
        {agmx?.is_member && <TopicsPanel a={a} x={agmx} reload={reloadAgmx} reloadMeeting={refresh} />}
        {agmx && mt.kind === "agm" && <NominationsPanel a={a} x={agmx} reload={reloadAgmx} reloadMeeting={refresh} />}
      </>}
      {mt.kind === "agm" && member ? <AgmHelp mt={mt} x={agmx} year={club.year} /> : <MeetingHelp mt={mt} year={club.year} />}
      <ResultsPanel votes={votes} />
    </Page>
  );
}

function RsvpBlock({ a, onSaved }: { a: Row; onSaved: () => Promise<void> }) {
  const run = useAction();
  const [picking, setPicking] = useState(false);
  const mt = a.meeting, resp = a.rsvp?.response as Rsvp | undefined;
  async function save(response: Rsvp, holder: string | null, authorize: boolean) {
    if (await run(() => rpc("set_club_meeting_rsvp", { p_meeting: mt.id, p_response: response, p_proxy_holder: holder, p_authorize: authorize }), `Saved: ${RSVP_DONE[response]}.`)) {
      setPicking(false); await onSaved();
    }
  }
  async function cancelProxy() {
    if (!window.confirm("Cancel your proxy? You can then choose how you will take part.")) return;
    if (await run(() => rpc("cancel_club_meeting_proxy", { p_meeting: mt.id }), "Proxy cancelled.")) await onSaved();
  }
  return (
    <>
      {resp && <div className="rsvp-now">
        <b>{RSVP_DONE[resp]}</b>
        {resp === "proxy" && a.proxy && <div>Your proxy: <b>{a.proxy.holder_name}</b>{a.proxy.problem && <div className="error">Not currently valid: {a.proxy.problem}. Choose another member.</div>}</div>}
        {resp === "video" && (a.video?.link
          ? <div>Video meeting: <a href={a.video.link} target="_blank" rel="noopener noreferrer">{a.video.link}</a>{a.video.details && <div className="muted small">{a.video.details}</div>}</div>
          : <div className="muted small">The video meeting link will appear here when the executive adds it.</div>)}
      </div>}
      {(a.proxies_held || []).length > 0 && <div className="note"><b>Proxy authority you hold: </b>
        {a.proxies_held.map((p: Row) => p.grantor_name + (p.valid ? "" : " (not currently valid)")).join(", ")}
        <div className="muted small">This is separate from your own vote. Nothing is voted automatically.</div></div>}
      {mt.started ? <p className="muted small">The meeting has started. Ask the executive to record any change.</p> : <>
        <h3>{resp ? "Change how you will take part" : "How will you take part?"}</h3>
        <div className="choice-row" role="group" aria-label="How will you take part?">
          {(["in_person", "video", "proxy", "not_attending"] as Rsvp[]).map(k =>
            <button key={k} type="button" className="choice" aria-pressed={resp === k} onClick={() => (k === "proxy" ? setPicking(true) : void save(k, null, false))}>{RSVP[k]}</button>)}
        </div>
        {resp === "proxy" && a.proxy && !picking && <div className="row-btns"><button type="button" onClick={() => setPicking(true)}>Change proxy</button><button type="button" onClick={() => void cancelProxy()}>Cancel proxy</button></div>}
        {picking && <ProxyForm a={a} onSave={(holder) => save("proxy", holder, true)} onBack={() => setPicking(false)} />}
      </>}
    </>
  );
}

function ProxyForm({ a, onSave, onBack }: { a: Row; onSave: (holder: string) => Promise<void>; onBack: () => void }) {
  const [holder, setHolder] = useState<string>(a.proxy?.holder_membership_id || "");
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState("");
  const when = String(a.meeting.local_date || "").replace(/^[A-Za-z]+, /, "");
  const candidates: Row[] = a.proxy_candidates || [];
  return (
    <div className="proxy-box form">
      <h3>Voting by Proxy</h3>
      {!candidates.length && <p className="error">No member is eligible to hold a proxy right now.</p>}
      <label><span>Member who will hold your proxy (eligible voting members only)</span>
        <select value={holder} onChange={e => setHolder(e.target.value)}><option value="">Choose a member…</option>
          {candidates.map(c => <option key={c.membership_id} value={c.membership_id}>{c.name}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /><span>I authorize the selected member to act as my proxy for the {when} {a.meeting.title}.</span></label>
      <p className="muted small">Your proxy holder may vote on your behalf at the meeting. You can change or cancel this before it starts.</p>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row-btns">
        <button type="button" className="primary" onClick={() => { setErr(""); if (!holder) setErr("Choose the member who will hold your proxy."); else if (!ok) setErr("Tick the authorization to continue."); else void onSave(holder); }}>Save my proxy</button>
        <button type="button" onClick={onBack}>Back</button>
      </div>
    </div>
  );
}

function AttendeesCard({ a, onChange }: { a: Row; onChange: () => Promise<void> }) {
  const run = useAction();
  const mt = a.meeting;
  return (
    <section className="card club-card">
      <h3>Who is invited</h3>
      <p className="muted small">This meeting is shown to the {a.attendees.length} people invited to it and nobody else.{a.can_manage ? " President, Secretary or Treasurer: mark each person as they join." : ""}</p>
      {a.attendees.map((x: Row) => (
        <div key={x.membership_id} className={x.attendance && x.attendance !== "absent" ? "arow here" : "arow"}>
          <div><b>{x.name}</b>{x.offices?.length > 0 && <span className="muted small"> · {x.offices.join(", ")}</span>}</div>
          <div className="chips">{x.attendance ? <Pill tone={x.attendance === "absent" ? "" : "done"}>{ATTEND[x.attendance as keyof typeof ATTEND]}</Pill> : <Pill tone="soon">Not checked in</Pill>}</div>
          {a.can_manage && !mt.cancelled && <div className="row-btns" role="group" aria-label={`Attendance of ${x.name}`}>
            {([["present_in_person", "Here"], ["present_video", "Video"], ["absent", "Absent"]] as const).map(([st, label]) =>
              <button key={st} type="button" className={x.attendance === st ? "primary small-btn" : "small-btn"} aria-pressed={x.attendance === st}
                onClick={async () => { if (await run(() => rpc("set_club_meeting_attendance", { p_meeting: mt.id, p_membership: x.membership_id, p_status: st }), `${x.name}: ${ATTEND[st]}.`)) await onChange(); }}>{label}</button>)}
          </div>}
        </div>))}
    </section>
  );
}

// ------------------------------------------------------------------ deadlines (nominations open/close, topic submissions close)

export function closeWhen(what: "nominations" | "topics", m: Row | null, x?: Row | null) {
  const key = what + "_close_text";
  if (x && x[key]) return x[key] as string;
  if (m && m[key]) return m[key] as string;
  return m?.local_time ? `when the meeting starts (${m.local_date}, ${m.local_time})` : "when the meeting starts";
}
export function closeIsOpen(what: "nominations" | "topics", m: Row | null, x?: Row | null) {
  const key = what + "_open";
  if (x && typeof x[key] === "boolean") return x[key] as boolean;
  if (m && typeof m[key] === "boolean") return m[key] as boolean;
  return !(m && m.started);
}

export async function saveDeadlines(meetingId: string, nomIso: string | null, topIso: string | null) {
  await rpc("set_club_meeting_deadlines", { p_meeting: meetingId, p_nominations_close_at: nomIso, p_topics_close_at: topIso });
}
export async function saveNominationsOpen(meetingId: string, opensIso: string | null) {
  await rpc("set_club_nominations_open", { p_meeting: meetingId, p_opens_at: opensIso });
}

/** "Topic submissions close Sunday, October 18 at 5:30 PM" with Close now / Open now buttons for the executive. */
export function DeadlineLine({ what, label, mt, exec, onChange }: { what: "nominations" | "topics"; label: string; mt: Row; exec: boolean; onChange: () => Promise<void> }) {
  const run = useAction();
  const open = closeIsOpen(what, mt), when = closeWhen(what, mt);
  const notYet = what === "nominations" && !!mt.nominations_not_yet;
  async function openNow() {
    if (!window.confirm("Open nominations now? They close 24 hours from now unless you set a close time under Details.")) return;
    if (await run(() => saveNominationsOpen(mt.id, new Date().toISOString()), "Nominations are open.")) await onChange();
  }
  async function closeNow() {
    if (!window.confirm(`Close ${what} now? Members can no longer ${what === "topics" ? "submit or edit topics (they can still withdraw their own until the meeting starts)" : "nominate anyone (a nominee can still accept or decline until the meeting starts)"} for "${mt.title}". You can reopen by setting a later time under Details.`)) return;
    const nom = what === "nominations" ? new Date().toISOString() : (mt.nominations_close_set ? mt.nominations_close_at : null);
    const top = what === "topics" ? new Date().toISOString() : (mt.topics_close_set ? mt.topics_close_at : null);
    if (await run(() => saveDeadlines(mt.id, nom, top), `${label} closed.`)) await onChange();
  }
  return (
    <p className="note small">
      <b>{notYet ? `${label} open ${mt.nominations_opens_text} and close ${when}.` : `${label} ${open ? "close" : "closed"} ${when}.`}</b>{" "}
      {exec && (notYet ? <button type="button" className="small-btn" onClick={() => void openNow()}>Open nominations now</button>
        : open ? <button type="button" className="small-btn" onClick={() => void closeNow()}>Close {what} now</button>
        : <span>To reopen, set a later time under Details.</span>)}
    </p>
  );
}

// ------------------------------------------------------------------ topics (member)

function TopicsPanel({ a, x, reload, reloadMeeting }: { a: Row; x: Row; reload: () => Promise<void>; reloadMeeting: () => Promise<void> }) {
  const run = useAction();
  const [form, setForm] = useState<{ id?: string; subject: string; details: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");
  const mt = a.meeting;
  const execLine = a.can_view_admin ? <DeadlineLine what="topics" label="Topic submissions" mt={mt} exec onChange={reloadMeeting} /> : null;
  async function save() {
    if (!form) return;
    setErr("");
    const s = form.subject.trim(), d = form.details.trim();
    if (s.length < 3) { setErr("Give your topic a short title."); return; }
    if (!d) { setErr("Add some details so the executive understands."); return; }
    try {
      if (form.id) await rpc("update_club_agm_topic", { p_topic: form.id, p_subject: s, p_details: d });
      else await rpc("submit_club_agm_topic", { p_meeting: mt.id, p_subject: s, p_details: d });
      setNotice(form.id ? `Saved your changes to "${s}".` : `Received. "${s}" has been sent to the executive.`);
      setForm(null); await reload();
    } catch (e) { setErr((e as Error).message); }
  }
  async function withdraw(t: Row) {
    if (!window.confirm(`Withdraw "${t.subject}"? The executive will see that you withdrew it.`)) return;
    if (await run(() => rpc("withdraw_club_agm_topic", { p_topic: t.id }))) { setNotice(`Withdrawn: "${t.subject}".`); await reload(); }
  }
  return (
    <section id="topics" className="card club-card">
      <h3>Something you want discussed?</h3>
      <p>If there is a concern, question, idea or topic you would like brought up at the meeting, submit it here.</p>
      {x.topics_open ? <>
        {form ? <div className="form">
          <label><span>Subject</span><input maxLength={120} placeholder="A short title" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} /></label>
          <label><span>Details</span><textarea maxLength={4000} rows={6} placeholder="Explain the concern, question, suggestion or topic" value={form.details} onChange={e => setForm({ ...form, details: e.target.value })} /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="row-btns"><button type="button" className="primary" onClick={() => void save()}>{form.id ? "Save changes" : "Submit topic"}</button><button type="button" onClick={() => setForm(null)}>Cancel</button></div>
        </div> : <button type="button" className="primary" onClick={() => { setNotice(""); setForm({ subject: "", details: "" }); }}>Submit a concern or topic</button>}
        {execLine || <p className="muted small">Topic submissions close {closeWhen("topics", mt, x)}.</p>}
      </> : execLine || <p className="muted small">Topic submissions closed {closeWhen("topics", mt, x)}. Speak to the executive.</p>}
      {notice && <p className="ok-text" role="status">{notice}</p>}
      {(x.my_topics || []).length > 0 && <>
        <h4>Your topics</h4>
        {x.my_topics.map((t: Row) => {
          const canWithdraw = typeof t.can_withdraw === "boolean" ? t.can_withdraw : t.can_edit;
          return (
            <div key={t.id} className="arow">
              <div><b>{t.subject}</b></div>
              <div className="chips"><Pill tone={t.status === "addressed" ? "done" : t.status === "on_agenda" ? "later" : t.status === "submitted" ? "soon" : ""}>{TOPIC[t.status]}</Pill>
                <span className="muted small">Submitted {dateText(t.created_at)}{t.updated_at !== t.created_at ? ` · edited ${dateText(t.updated_at)}` : ""}</span></div>
              <div className="pre small">{t.details}</div>
              {(t.can_edit || canWithdraw) ? <div className="row-btns">
                {t.can_edit && <button type="button" className="small-btn" onClick={() => { setNotice(""); setForm({ id: t.id, subject: t.subject, details: t.details }); }}>Edit</button>}
                {canWithdraw && <button type="button" className="small-btn" onClick={() => void withdraw(t)}>Withdraw</button>}
              </div> : t.status === "addressed" ? <div className="muted small">The executive has addressed this topic, so it can no longer be changed.</div> : null}
            </div>);
        })}
      </>}
    </section>
  );
}

// ------------------------------------------------------------------ nominations (member, AGM only)

function NominationsPanel({ a, x, reload, reloadMeeting }: { a: Row; x: Row; reload: () => Promise<void>; reloadMeeting: () => Promise<void> }) {
  const run = useAction();
  const [notice, setNotice] = useState("");
  const mt = a.meeting;
  const agmName = mt.kind === "agm" ? `${mt.year} Red Deer Reavers AGM` : mt.title;
  const execLine = a.can_view_admin ? <DeadlineLine what="nominations" label="New nominations" mt={mt} exec onChange={reloadMeeting} /> : null;
  async function answer(n: Row, response: "accept" | "decline" | "withdraw") {
    if (response === "decline" && !window.confirm(`Decline the nomination for ${n.label}?`)) return;
    if (response === "withdraw" && !window.confirm(`Withdraw your candidacy for ${n.label}?`)) return;
    if (await run(() => rpc("respond_to_club_nomination", { p_nomination: n.id, p_response: response }))) {
      setNotice(response === "accept" ? `You accepted the nomination for ${n.label}. You are now a candidate.` : response === "decline" ? `You declined the nomination for ${n.label}.` : `You withdrew your candidacy for ${n.label}.`);
      await reload();
    }
  }
  return (
    <section id="nominations" className="card club-card">
      <h3>Executive Nominations</h3>
      {(x.to_respond || []).map((n: Row) => (
        <div key={n.id} className="nominated-box">
          <h3>You've Been Nominated</h3>
          <p>You have been nominated for {n.label} for the {agmName}.</p>
          <dl className="facts"><dt>Nominated by</dt><dd>{(n.nominated_by || []).join(", ")}</dd><dt>Role</dt><dd>{n.label}</dd><dt>Date</dt><dd>{dateText(n.nominated_at)}</dd></dl>
          <div className="row-btns"><button type="button" className="primary" onClick={() => void answer(n, "accept")}>Accept Nomination</button><button type="button" onClick={() => void answer(n, "decline")}>Decline Nomination</button></div>
        </div>))}
      {(x.my_candidacies || []).map((c: Row) => c.status === "accepted"
        ? <p key={c.id} className="note">You are an accepted candidate for <b>{c.label}</b>. <button type="button" className="small-btn" onClick={() => void answer(c, "withdraw")}>Withdraw my candidacy</button></p>
        : (c.status === "declined" || c.status === "withdrawn") ? <p key={c.id} className="muted small">Your nomination for {c.label}: {NOM[c.status]}.</p> : null)}
      {notice && <p className="ok-text" role="status">{notice}</p>}
      {x.can_nominate ? <>
        <NominateForm mt={mt} x={x} agmName={agmName} onDone={async msg => { setNotice(msg); await reload(); }} />
        {execLine || <p className="muted small">New nominations close {closeWhen("nominations", mt, x)}.</p>}
      </> : x.nominate_blocked ? <><p className="muted small">{x.nominate_blocked}</p>{execLine}</> : null}
      <h4>{mt.year} Executive Nominations</h4>
      <p className="muted small">Nominations only prepare the list of candidates. They do not change who holds an office: current officers stay in place unless members vote otherwise at the AGM. Only accepted nominations are confirmed candidates.</p>
      {(x.board || []).map((o: Row) => {
        const acc = o.candidates.filter((c: Row) => c.status === "accepted"), wait = o.candidates.filter((c: Row) => c.status === "awaiting_acceptance");
        return (
          <div key={o.office} className="office-card">
            <h4>{o.label}</h4>
            <div>Current officer: <b>{officerName(o.office, o.current_officer)}</b></div>
            <div>Accepted candidates: {acc.length ? <b>{acc.map((c: Row) => c.name).join(", ")}</b> : <span className="muted small">none yet</span>}</div>
            {wait.length > 0 && <div className="muted small">Nominated, awaiting acceptance: {wait.map((c: Row) => c.name).join(", ")}</div>}
          </div>);
      })}
    </section>
  );
}

function NominateForm({ mt, x, agmName, onDone }: { mt: Row; x: Row; agmName: string; onDone: (msg: string) => Promise<void> }) {
  const [mode, setMode] = useState<"self" | "other" | null>(null);
  const [office, setOffice] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const nominee = mode === "other" ? (x.nominees || []).find((c: Row) => c.membership_id === target) : null;
  const ready = !!office && (mode === "self" || !!nominee);
  async function submit() {
    if (!office) return;
    setBusy(true); setErr("");
    try {
      await rpc("nominate_for_club_office", { p_meeting: mt.id, p_office: office, p_nominee: mode === "self" ? null : target });
      const msg = mode === "self" ? `Done: you are a candidate for ${OFFICE[office]}.` : `Nomination sent. ${nominee?.name} must accept the nomination for ${OFFICE[office]} before becoming a candidate.`;
      setMode(null); setOffice(null); setTarget("");
      await onDone(msg);
    } catch (e) { setErr(words(e)); }
    finally { setBusy(false); }
  }
  return (
    <div className="nominate-box form">
      <div className="choice-row" role="group" aria-label="Who are you nominating?">
        <button type="button" className="choice" aria-pressed={mode === "self"} onClick={() => setMode(mode === "self" ? null : "self")}>Nominate Myself</button>
        <button type="button" className="choice" aria-pressed={mode === "other"} onClick={() => setMode(mode === "other" ? null : "other")}>Nominate Another Member</button>
      </div>
      {mode && <>
        {mode === "other" && <label><span>Member (voting members only)</span>
          <select value={target} onChange={e => setTarget(e.target.value)}><option value="">Choose a member…</option>
            {(x.nominees || []).map((c: Row) => <option key={c.membership_id} value={c.membership_id}>{c.name}</option>)}</select></label>}
        <span className="muted small">Executive role</span>
        <div className="choice-row" role="group" aria-label="Executive role">
          {Object.entries(OFFICE).map(([k, v]) => <button key={k} type="button" className="choice" aria-pressed={office === k} onClick={() => setOffice(k)}>{v}</button>)}
        </div>
        {ready && office && <p className="note">{mode === "self" ? `You are nominating yourself for ${OFFICE[office]} at the ${agmName}.` : `You are nominating ${nominee?.name} for ${OFFICE[office]} at the ${agmName}. ${nominee?.name} must accept before becoming a candidate.`}</p>}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row-btns"><button type="button" className="primary" disabled={!ready || busy} onClick={() => void submit()}>Confirm Nomination</button></div>
      </>}
    </div>
  );
}

// ------------------------------------------------------------------ help

const Item = ({ title, children }: { title: string; children: ReactNode }) => <details className="help-item"><summary>{title}</summary><div className="help-body">{children}</div></details>;

function MeetingHelp({ mt, year }: { mt: Row; year: Row | null }) {
  return (
    <section className="card club-card">
      <h3>How this works</h3>
      {mt.kind !== "vote" && <Item title="Taking part">
        <p>Tell the club how you will take part with the buttons above: In Person, Video Call, Voting by Proxy or Not Attending. You can change your answer until the meeting starts.</p>
        <p>If you can vote but can't be there, choose Voting by Proxy and pick a member who can vote to carry your vote. You can change or cancel it before the meeting.</p>
      </Item>}
      <Item title="Voting">
        <p>When the executive opens a question it appears at the top of this page: keep the app open and tap your choice. You can change your ballot until the question closes. Ballots are secret: nobody sees how you voted.</p>
        <p>If you hold another member's proxy, you cast a separate ballot for them. Results appear here once a question is closed.</p>
      </Item>
      <Item title="Who can vote"><p>Approved members who are 18 or older and shown as ELIGIBLE TO VOTE{year?.fee_waived ? ` (the ${year.year} fee is waived)` : ", with this year's fee paid"}. Your voting status is shown on this page and under My membership.</p></Item>
      {mt.kind !== "vote" && <Item title="Raising a topic"><p>Use "Something you want discussed?" above to send the executive a topic, question or concern before the meeting. You can edit or withdraw it until the meeting starts.</p></Item>}
    </section>
  );
}

function AgmHelp({ mt, x, year }: { mt: Row; x: Row | null; year: Row | null }) {
  const waived = !!year?.fee_waived;
  const holder = (office: string) => officerName(office, (x?.board || []).find((b: Row) => b.office === office)?.current_officer);
  const roles: [string, string, string][] = [["president", "President", "Helps lead the society and meetings."],
    ["secretary", "Secretary", "Helps keep society records, meeting information and official paperwork organized."],
    ["treasurer", "Treasurer", "Helps manage the society's money and financial records."]];
  return (
    <section className="card club-card">
      <h3>How the AGM Works</h3>
      <p className="muted small">Tap a heading to open it.</p>
      <Item title="Who can vote?">
        <p>You can vote at the AGM if you are 18 or older, an approved Red Deer Reavers member, and shown on this page as ELIGIBLE TO VOTE.</p>
        <p>{waived ? `Membership fees are waived for ${mt.year}. You don't need to pay the normal ${money(year?.dues_cents)} fee to vote this year.` : `The ${mt.year} membership fee is ${year ? money(year.dues_cents) : "set by the club"}, paid to the Treasurer.`}</p>
        <p>Making an account is not enough on its own. You also need an approved membership. Members under 18 are welcome but cannot vote.</p>
      </Item>
      <Item title="How to join">
        <ol><li>Open <b>My membership</b> in the menu, fill in the form and tap "Apply to join".</li><li>Wait for the executive to approve you. Until then it says Membership Application Pending.</li>
          <li>{waived ? `The ${mt.year} fee is waived, so there is nothing to pay.` : `Pay the ${mt.year} fee to the Treasurer.`}</li><li>Once you are approved and eligible, this page says ELIGIBLE TO VOTE.</li></ol>
      </Item>
      <Item title="Executive roles">
        <p>The Reavers have three executive positions.</p>
        {roles.map(([k, label, about]) => <div key={k} className="help-role"><b>{label}</b><div>{about}</div>{x?.board && <div className="muted small">Currently: <b>{holder(k)}</b></div>}</div>)}
      </Item>
      <Item title="How nominations work">
        <p>Any member who can vote can put their name forward for President, Secretary or Treasurer, or nominate another member who can vote.</p>
        <p>A nomination does <b>not</b> give anyone the job. The decision is made at the AGM election. If nobody runs against the current officer, they stay in the position.</p>
        <p>The person you nominate must accept before they are a confirmed candidate. They see "You've Been Nominated" when they sign in, with Accept and Decline buttons.</p>
        <p className="muted small">New nominations {x?.nominations_not_yet ? `open ${x.nominations_opens_text} and ` : ""}close {closeWhen("nominations", mt, x)}. A member who has been nominated can still accept or decline until the AGM starts.</p>
      </Item>
      <Item title="Submit an AGM topic">
        <p>Have something you want discussed at the AGM: an idea, something that should change, a question for the executive, an event or practice idea? Use "Something you want discussed?" above.</p>
        <p>You can edit it until topic submissions close ({closeWhen("topics", mt, x)}) and withdraw it until the AGM starts, unless the executive has marked it Addressed. Only you and the executive can see what you submit.</p>
      </Item>
      <Item title="RSVP and proxy voting">
        <p><b>AGM: </b>{mt.local_date} at {mt.local_time}{mt.location ? ", " + mt.location : ""}.</p>
        <p>Tell the club how you plan to take part: In Person, Video Call (the link appears here once the executive adds it), Voting by Proxy, or Not Attending. You can change your answer until the AGM starts.</p>
        <p>If you can vote but can't attend, choose another member who can vote to hold your proxy: tap "Voting by Proxy", choose them, tick the authorization and tap "Save my proxy".</p>
      </Item>
    </section>
  );
}
