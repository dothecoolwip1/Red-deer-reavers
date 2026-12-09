import { useCallback, useEffect, useRef, useState } from "react";
import { OFFICE, rpc, timeText, type Row } from "../../data/club";
import { Pill, useAction, useToast } from "../../ui";

// Votes at a meeting. Members see opened questions and vote (their own ballot, plus one for each member whose proxy they hold); results
// show once a question is closed. The executive writes, opens and closes questions. Ballots are secret: the executive can see who has
// voted, never how anyone voted.

const BUZZ_KEY = "rdr-vote-buzz";
const buzzOn = () => { try { return localStorage.getItem(BUZZ_KEY) === "1"; } catch { return false; } };

/** club_question_list for one meeting, refreshed every 8 seconds while the page is open (and on screen, unless buzz is on). */
export function useVotes(meeting: Row | null, onOpened?: () => void) {
  const id = meeting?.id as string | undefined;
  const [votes, setVotes] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const openIds = useRef<string[] | null>(null);
  const reload = useCallback(async () => {
    if (!id) return;
    try {
      const data = await rpc("club_question_list", { p_meeting: id });
      const open = (data?.questions || []).filter((q: Row) => q.status === "open");
      const before = openIds.current;
      openIds.current = open.map((q: Row) => q.id);
      if (before && buzzOn()) {
        const fresh = open.filter((q: Row) => !before.includes(q.id));
        if (fresh.length) {
          if (navigator.vibrate) navigator.vibrate([220, 120, 220]);
          if ("Notification" in window && Notification.permission === "granted")
            fresh.forEach((q: Row) => { try { new Notification("Vote open: " + q.title, { body: `${meeting?.title || "Red Deer Reavers"}: cast your ballot now.`, tag: "rdr-vote-" + q.id }); } catch { /* ignore */ } });
          onOpened?.();
        }
      }
      setVotes(data); setError("");
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === "42501" ? "" : (e as Error).message); setVotes(null);
    }
  }, [id, meeting?.title, onOpened]);
  useEffect(() => {
    setVotes(null); openIds.current = null;
    if (!id || meeting?.cancelled) return;
    void reload();
    const timer = setInterval(() => { if (!document.hidden || buzzOn()) void reload(); }, 8000);
    return () => clearInterval(timer);
  }, [id, meeting?.cancelled, reload]);
  return { votes, error, reload };
}

const optionLabel = (q: Row, key: string) => (q.options || []).find((o: Row) => o.key === key)?.label ?? key;
const ballotChoice = (q: Row, membershipId: string) => (q.my_ballots || []).find((b: Row) => b.membership_id === membershipId)?.choice ?? null;

/** Open questions still waiting for one of this person's ballots (their own or a proxy's). */
export const pendingOpen = (vt: Row | null) =>
  (vt?.questions || []).filter((q: Row) => q.status === "open" && (vt?.voters || []).some((v: Row) => v.can && !ballotChoice(q, v.membership_id)));

export function ResultBars({ q }: { q: Row }) {
  const t = q.tally;
  if (!t) return null;
  const total = Number(t.total) || 0;
  let best = 0;
  (t.options || []).forEach((o: Row) => { if (o.key !== "abstain") best = Math.max(best, Number(o.votes) || 0); });
  return (
    <div className="vote-results">
      {(t.options || []).map((o: Row) => {
        const n = Number(o.votes) || 0, pct = total ? Math.round((n * 100) / total) : 0, lead = q.status === "closed" && n > 0 && n === best && o.key !== "abstain";
        return (
          <div key={o.key} className={lead ? "vote-row lead" : "vote-row"}>
            <div className="vote-row-head"><b>{o.label}</b><span>{n} {n === 1 ? "vote" : "votes"}{total ? ` · ${pct}%` : ""}</span></div>
            <div className="bar"><span style={{ width: `${pct}%` }} /></div>
          </div>);
      })}
      <p className="muted small">{total} of {t.eligible != null ? t.eligible : q.eligible_count} eligible ballots
        {q.status === "closed" ? ` · closed ${timeText(q.closed_at)}${q.auto_closed ? " (24 hours after it opened)" : ""}` : " so far"}</p>
    </div>
  );
}

function QuestionCard({ q, vt, onVoted }: { q: Row; vt: Row; onVoted: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const open = q.status === "open";
  async function cast(voter: Row, key: string) {
    setBusy(true);
    try {
      await rpc("cast_club_ballot", { p_question: q.id, p_choice: key, p_for_membership: voter.self ? null : voter.membership_id });
      toast(`${voter.self ? "Your vote" : "Vote for " + voter.name} on "${q.title}": ${optionLabel(q, key)}.`);
      onVoted();
    } catch (e) { toast((e as Error).message, true); }
    finally { setBusy(false); }
  }
  return (
    <section className={`card vote-q ${q.status}`}>
      <div className="chips"><Pill tone={open ? "done" : ""}>{open ? "Open for voting" : "Closed"}</Pill><Pill tone="later">{q.kind === "election" ? "Election: " + OFFICE[q.office] : "Motion"}</Pill></div>
      <h3>{q.title}</h3>
      {q.details && <p className="pre">{q.details}</p>}
      {open && (vt.voters || []).map((voter: Row) => {
        const mine = ballotChoice(q, voter.membership_id);
        return (
          <div key={voter.membership_id} className="vote-block">
            <div className="vote-who"><b>{voter.self ? "Your vote" : `Vote for ${voter.name} (proxy)`}</b>{mine ? <Pill tone="done">Voted: {optionLabel(q, mine)}</Pill> : <Pill tone="soon">Not voted yet</Pill>}</div>
            {!voter.can ? <p className="error small">{voter.why ? voter.why.charAt(0).toUpperCase() + voter.why.slice(1) + "." : "Cannot vote."}</p> : <>
              <div className="choice-row" role="group" aria-label={`${voter.self ? "Your vote" : "Vote for " + voter.name} on ${q.title}`}>
                {(q.options || []).map((o: Row) => <button key={o.key} type="button" className="choice" aria-pressed={mine === o.key} disabled={busy} onClick={() => void cast(voter, o.key)}>{o.label}</button>)}
              </div>
              {mine && <p className="muted small">You can change this until the question closes.</p>}
            </>}
          </div>);
      })}
      {open && <p className="muted small">{q.ballots_in} of {q.eligible_count} eligible ballots in.</p>}
      {open && q.closes_text && <p className="muted small">Voting closes {q.closes_text} (24 hours after it opened), or earlier if the executive closes it.</p>}
      <ResultBars q={q} />
    </section>
  );
}

function BuzzRow() {
  const toast = useToast();
  const [on, setOn] = useState(buzzOn());
  const perm = "Notification" in window ? Notification.permission : "unsupported";
  function flip() {
    const next = !on;
    try { localStorage.setItem(BUZZ_KEY, next ? "1" : "0"); } catch { /* ignore */ }
    setOn(next);
    if (next) {
      if (navigator.vibrate) navigator.vibrate(80);
      if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
      toast("You'll be buzzed when a vote opens while the app is open on your phone.");
    } else toast("Buzz is off.");
  }
  return (
    <div className="buzz">
      <button type="button" aria-pressed={on} onClick={flip}>{on ? "Buzz when a vote opens: on" : "Buzz me when a vote opens"}</button>
      <span className="muted small">{on ? (perm === "granted" ? "Vibrates and shows a notification." : perm === "denied" ? "Notifications are blocked in your browser: you still get the vibration while the app is open." : "Vibrates while the app is open.")
        : "Keep the app open during the meeting and your phone buzzes when the executive opens a vote."}</span>
    </div>
  );
}

/** The open questions, at the top of a meeting page. */
export function VotingPanel({ meeting, votes, error, onVoted, upcoming }: { meeting: Row; votes: Row | null; error: string; onVoted: () => void; upcoming: boolean }) {
  const qs = (votes?.questions || []).filter((q: Row) => q.status !== "draft");
  const open = qs.filter((q: Row) => q.status === "open"), closed = qs.filter((q: Row) => q.status === "closed");
  return (
    <section id="vote-panel" className="card club-card">
      <h2>Voting</h2>
      {meeting.cancelled ? <p className="muted">This meeting was cancelled.</p>
        : error ? <p className="error">{error}</p>
        : !votes ? <p className="muted">Checking for open questions…</p>
        : <>
          {votes.is_member && upcoming && <BuzzRow />}
          {!open.length ? <>
            <p>{closed.length ? "No question is open right now. Results so far are at the bottom of this page."
              : meeting.kind === "vote" ? "No question is open yet. When the executive opens it, it appears here."
              : "No question is open yet. When the executive opens a vote during the meeting, it appears here."}</p>
            {!votes.is_member && <p className="muted small">Only members vote.</p>}
          </> : <>
            {votes.is_member && !votes.eligible && !votes.gave_proxy && <p className="error small">You are not currently eligible to vote: see your voting status below.</p>}
            {votes.gave_proxy && <p className="muted small">You gave your proxy for this meeting, so your proxy holder votes for you. Cancel the proxy below to vote yourself.</p>}
            {open.map((q: Row) => <QuestionCard key={q.id} q={q} vt={votes} onVoted={onVoted} />)}
          </>}
        </>}
    </section>
  );
}

export function ResultsPanel({ votes }: { votes: Row | null }) {
  const closed = (votes?.questions || []).filter((q: Row) => q.status === "closed");
  if (!votes || !closed.length) return null;
  return (
    <section className="card club-card">
      <h2>Results</h2>
      {closed.map((q: Row) => <QuestionCard key={q.id} q={q} vt={votes} onVoted={() => undefined} />)}
    </section>
  );
}

// ------------------------------------------------------------------ executive: write, open and close questions; who has voted (never how)

type QForm = { id?: string; kind: string; office: string; title: string; details: string };

function QuestionForm({ meetingId, initial, onDone }: { meetingId: string; initial: QForm | null; onDone: () => void }) {
  const run = useAction();
  const [f, setF] = useState<QForm>(initial || { kind: "motion", office: "president", title: "", details: "" });
  const [err, setErr] = useState("");
  const set = (patch: Partial<QForm>) => setF(x => ({ ...x, ...patch }));
  async function save() {
    setErr("");
    if (f.kind !== "election" && f.title.trim().length < 3) { setErr("Give the question a short title."); return; }
    const ok = await run(() => f.id
      ? rpc("update_club_question", { p_question: f.id, p_title: f.title.trim(), p_details: f.details.trim() || null })
      : rpc("create_club_question", { p_meeting: meetingId, p_kind: f.kind, p_title: f.title.trim(), p_details: f.details.trim() || null, p_office: f.kind === "election" ? f.office : null }),
    f.id ? "Question updated." : "Question added as a draft. Open it when the meeting reaches it.");
    if (ok) { if (!f.id) setF({ kind: "motion", office: "president", title: "", details: "" }); onDone(); }
  }
  return (
    <section className="card club-card form">
      <h3>{f.id ? "Edit the question" : "Add a question"}</h3>
      <label><span>Kind</span>
        <select value={f.kind} disabled={!!f.id} onChange={e => set({ kind: e.target.value })}>
          <option value="motion">Motion (Yes / No / Abstain)</option>
          <option value="election">Election (from the accepted nominations)</option>
        </select></label>
      {f.kind === "election" && <label><span>Office</span>
        <select value={f.office} disabled={!!f.id} onChange={e => set({ office: e.target.value })}>
          {Object.entries(OFFICE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>}
      <label><span>Title</span><input maxLength={160} value={f.title} placeholder={f.kind === "election" ? `Election: ${OFFICE[f.office]} (default)` : "e.g. Approve the 2026 budget"} onChange={e => set({ title: e.target.value })} /></label>
      <label><span>Details</span><textarea maxLength={2000} rows={3} value={f.details} placeholder="What members are voting on (optional)" onChange={e => set({ details: e.target.value })} /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row-btns"><button className="primary" type="button" onClick={() => void save()}>{f.id ? "Save changes" : "Add question"}</button>
        {f.id && <button type="button" onClick={onDone}>Cancel</button>}</div>
    </section>
  );
}

export function VotingAdmin({ meeting, votes, reload }: { meeting: Row; votes: Row | null; reload: () => Promise<void> }) {
  const run = useAction();
  const toast = useToast();
  const [editing, setEditing] = useState<QForm | null>(null);
  const [ballots, setBallots] = useState<{ id: string; data: Row } | null>(null);
  if (!votes) return <p className="muted">Loading…</p>;
  const manage = !!votes.can_manage;
  const act = async (fn: string, q: Row, done: string, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    if (await run(() => rpc(fn, { p_question: q.id }), `"${q.title}": ${done}`)) await reload();
  };
  async function turnout(q: Row) {
    if (ballots?.id === q.id) { setBallots(null); return; }
    try { setBallots({ id: q.id, data: await rpc("club_question_ballots", { p_question: q.id }) }); } catch (e) { toast((e as Error).message, true); }
  }
  const qs: Row[] = votes.questions || [];
  return (
    <div>
      <p className="muted small">Members vote on their phones from this meeting's page. Open a question when the meeting reaches it (members vote with their own ballot, plus one for each proxy they hold). Each question closes on its own 24 hours after it opens; close it earlier to freeze the result sooner. Ballots are secret: you can see who has voted, never how.</p>
      {manage && !editing && <QuestionForm meetingId={meeting.id} initial={null} onDone={() => void reload()} />}
      {editing && <QuestionForm meetingId={meeting.id} initial={editing} onDone={() => { setEditing(null); void reload(); }} />}
      {!qs.length && <p className="empty">No questions yet.</p>}
      {qs.map(q => (
        <section key={q.id} className={`card club-card vote-q ${q.status}`}>
          <div className="chips">
            <Pill tone={q.status === "open" ? "done" : q.status === "draft" ? "soon" : ""}>{q.status === "open" ? "Open" : q.status === "draft" ? "Draft (members don't see it)" : "Closed"}</Pill>
            <Pill tone="later">{q.kind === "election" ? "Election: " + OFFICE[q.office] : "Motion"}</Pill>
          </div>
          <h3>{q.title}</h3>
          {q.details && <p className="pre">{q.details}</p>}
          <p className="muted small">Choices: {(q.options || []).map((o: Row) => o.label).join(" · ")}</p>
          {q.status === "open" && q.closes_text && <p className="note small"><b>Closes on its own {q.closes_text}.</b> Close and count below to end it earlier.</p>}
          {q.status === "closed" && q.auto_closed && <p className="muted small">Closed on its own {timeText(q.closed_at)}, 24 hours after it opened.</p>}
          {q.status !== "draft" && <ResultBars q={q} />}
          <div className="row-btns">
            {manage && q.status === "draft" && <>
              <button className="primary" type="button" onClick={() => void act("open_club_question", q, "Open for voting.", `Open "${q.title}" for voting now?`)}>Open for voting</button>
              <button type="button" onClick={() => setEditing({ id: q.id, kind: q.kind, office: q.office || "president", title: q.title, details: q.details || "" })}>Edit</button>
              <button type="button" onClick={() => void act("delete_club_question", q, "Removed.", `Remove the draft "${q.title}"?`)}>Remove</button>
            </>}
            {manage && q.status === "open" && <button className="primary" type="button" onClick={() => void act("close_club_question", q, "Closed: the result is final.", `Close "${q.title}" now, before its 24 hours are up? No more ballots after this; the result is final.`)}>Close and count now</button>}
            {(manage || votes.can_see_ballots) && q.status !== "draft" && <button type="button" onClick={() => void turnout(q)}>{ballots?.id === q.id ? "Hide turnout" : "Who has voted"}</button>}
          </div>
          {ballots && ballots.id === q.id && (
            <div className="ballot-list">
              <p className="muted small">Turnout only: who has a ballot in. How anyone voted is never shown to anyone. Every look is recorded in the audit log.</p>
              {(ballots.data.ballots || []).map((b: Row, i: number) => (
                <div key={i} className="arow"><div><b>{b.voter}</b>{b.cast_by && <small className="muted"> · cast by {b.cast_by} (proxy)</small>}</div>
                  <div className="chips"><Pill tone="done">Ballot in</Pill><span className="muted small">{timeText(b.changed_at)}{b.changes > 0 ? ` · changed ${b.changes} ${b.changes === 1 ? "time" : "times"}` : ""}</span></div></div>))}
              {(ballots.data.not_voted || []).length > 0 && <p className="muted small">Not voted: {ballots.data.not_voted.join(", ")}</p>}
              {!(ballots.data.ballots || []).length && <p className="muted small">No ballots yet.</p>}
            </div>)}
        </section>))}
    </div>
  );
}
