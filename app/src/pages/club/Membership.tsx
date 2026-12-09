import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BOS_URL, BYLAWS_URL, DISCORD_INVITE, DUES, MEMBERSHIP, dateText, money, rpc, words, type Row } from "../../data/club";
import { ensurePush, pushSupported, useInstall } from "../../data/push";
import { TEAM_SLUG } from "../../data/website";
import { todayIso, useStore, useToast, Page, Pill } from "../../ui";
import { ClubGate, useClub } from "./ClubContext";

// My membership: the yearly club membership record and voting status, the application to join, the BuhurtOS fighter profile,
// notifications, putting the app on your phone, and help.

export function VoteBanner({ eligible, reasons }: { eligible: boolean; reasons?: string[] }) {
  return (
    <div className={eligible ? "vote-banner yes" : "vote-banner no"}>
      <b>{eligible ? "ELIGIBLE TO VOTE" : "NOT CURRENTLY ELIGIBLE TO VOTE"}</b>
      {!eligible && reasons && reasons.length > 0 && <span>{reasons.join(" · ")}</span>}
    </div>
  );
}

export function Membership() {
  const club = useClub();
  const store = useStore();
  const gate = ClubGate({ club });
  const m = club.mine;
  const offices: string[] = (club.overview?.offices || []).map((x: Row) => x.label);
  return (
    <Page title="My membership" intro="Your Red Deer Reavers membership, voting status and fighter profile.">
      {gate || <>
        {m ? (
          <section className="card club-card">
            <h2>{m.status === "pending" ? "Membership Application Pending" : `Membership: ${MEMBERSHIP[m.status]}`}</h2>
            <VoteBanner eligible={m.eligible} reasons={m.reasons} />
            <dl className="facts">
              <dt>Member</dt><dd>{m.full_name}</dd>
              <dt>Membership</dt><dd><Pill tone={m.status === "active" ? "done" : "soon"}>{MEMBERSHIP[m.status]}</Pill> {m.year}</dd>
              <dt>{m.year} membership fee</dt><dd>{m.fee_waived ? <b>WAIVED</b> : <><Pill tone={m.dues_status === "unpaid" ? "soon" : "done"}>{DUES[m.dues_status]}</Pill> {money(m.dues_amount_cents)}</>}</dd>
              {offices.length > 0 && <><dt>Executive role</dt><dd>{offices.join(", ")}</dd></>}
              {m.discord_name && <><dt>Discord</dt><dd>{m.discord_name}</dd></>}
              <dt>Applied</dt><dd>{dateText(m.applied_at)}</dd>
            </dl>
            {m.status === "pending" && <><p className="muted small">The club executive will review your application. You can already RSVP to meetings.</p><AlertsButton label="Notify me when I'm approved" /></>}
            {m.status === "active" && !m.fee_waived && m.dues_status === "unpaid" && <p className="muted small">Pay your {money(club.year?.dues_cents)} membership fee to the Treasurer; they record it here.</p>}
          </section>
        ) : <JoinForm />}
        <FighterCard />
        <section className="card club-card">
          <h2>Notifications and your phone</h2>
          <p className="muted small">Get a notification when a vote opens, a meeting is posted or your membership is approved.</p>
          <AlertsButton label="Turn on notifications" />
          <InstallCard />
        </section>
        <section className="card club-card">
          <h2>Help</h2>
          <details className="help-item"><summary>Where things are</summary><div className="help-body">
            <p><b>Home</b> shows anything that needs you (a vote waiting for your ballot, an RSVP), the next meetings and the latest notices.</p>
            <p><b>Meetings</b> lists every upcoming and past meeting. Open one to RSVP, read the agenda, raise a topic and vote. Results stay on the meeting page.</p>
            <p><b>My membership</b> (this page) is your membership record, your fighter profile and this help.</p>
            {club.exec && <p><b>Club admin</b> in the menu has the executive's tools: running meetings, membership approvals and fees, notices and the fee history.</p>}
          </div></details>
          <details className="help-item"><summary>Voting</summary><div className="help-body">
            <p>Open the meeting when a vote is called: the open question is at the top of its page. Tap your choice; you can change it until the question closes. Ballots are secret.</p>
            <p>You can vote when you are an approved member, 18 or older{club.year?.fee_waived ? ` (the ${club.year.year} fee is waived)` : ", with the year's fee paid"}. If you can't attend a meeting, give your proxy to a member who can vote; they cast a separate ballot for you.</p>
          </div></details>
          <details className="help-item"><summary>Your account</summary><div className="help-body">
            <p>This is your BuhurtOS account: the same email and password work on <a href={BOS_URL + "/"} target="_blank" rel="noopener noreferrer">BuhurtOS</a> for events, teams and your fighter profile.</p>
            <p><a href={BYLAWS_URL} target="_blank" rel="noopener noreferrer">Club bylaws</a></p>
            <p>Questions? <a href="mailto:info@reddeerreavers.com">Email the club</a> or find us on <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">Discord</a>.</p>
          </div></details>
        </section>
        <section className="card club-card">
          <h2>Account</h2>
          <p className="muted small">Signed in as {store.session.email}.</p>
          <div className="row-btns">
            <a className="button" href={BOS_URL + "/account"} target="_blank" rel="noopener noreferrer">Account settings on BuhurtOS</a>
            <button type="button" onClick={() => void store.signOut()}>Sign out</button>
          </div>
        </section>
      </>}
    </Page>
  );
}

function JoinForm() {
  const club = useClub();
  const store = useStore();
  const toast = useToast();
  const year = club.year, o = club.overview;
  const [name, setName] = useState<string>(o?.suggested_name || store.session.name || "");
  const [discord, setDiscord] = useState("");
  const [dob, setDob] = useState("");
  const [adult, setAdult] = useState(false);
  const [bylaws, setBylaws] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!year) return <section className="card club-card"><h2>Join the Red Deer Reavers</h2><p>Membership is not open yet.</p></section>;
  if (!year.applications_open) return <section className="card club-card"><h2>Join the Red Deer Reavers</h2><p>Applications for {year.year} are closed. Ask the club executive.</p></section>;
  async function apply() {
    if (!year) return;
    setErr("");
    if (name.trim().length < 2) { setErr("Enter your full name."); return; }
    if (!dob && !adult) { setErr("Give your date of birth, or confirm you are 18 or older."); return; }
    if (!bylaws) { setErr("You must agree to follow the bylaws and team standards."); return; }
    setBusy(true);
    try {
      await rpc("apply_for_club_membership", { p_team: club.team?.id, p_year: year.year, p_full_name: name.trim(), p_discord_name: discord.trim() || null, p_date_of_birth: dob || null, p_adult_confirmed: adult, p_agree_bylaws: bylaws });
      toast("Application sent. The executive will review it.");
      await club.reload();
    } catch (e) { setErr(words(e)); }
    finally { setBusy(false); }
  }
  const offices: string[] = (o?.offices || []).map((x: Row) => x.label);
  return (
    <section className="card club-card form">
      <h2>Join the Red Deer Reavers</h2>
      {offices.length > 0 && <p>Your executive role: <b>{offices.join(", ")}</b>.</p>}
      <p className="muted small">{year.fee_waived ? <>The {year.year} membership fee is <b>waived</b>: nothing to pay.</> : <>The {year.year} membership fee is <b>{money(year.dues_cents)}</b>, paid to the Treasurer.</>} Account: {o?.email || store.session.email}.</p>
      <label><span>Full name (for the membership register)</span><input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      <label><span>Discord name (optional)</span><input maxLength={64} value={discord} onChange={e => setDiscord(e.target.value)} /></label>
      <label><span>Date of birth (optional if you confirm 18+ below)</span><input type="date" max={todayIso()} value={dob} onChange={e => setDob(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} /><span>I confirm I am 18 or older</span></label>
      <label className="check"><input type="checkbox" checked={bylaws} onChange={e => setBylaws(e.target.checked)} /><span>I agree to follow the Red Deer Reavers bylaws and team standards</span></label>
      <p className="small"><a href={BYLAWS_URL} target="_blank" rel="noopener noreferrer">Read the bylaws (opens in a new tab)</a></p>
      <p className="muted small">Members under 18 are welcome but cannot vote.</p>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row-btns"><button type="button" className="primary" disabled={busy} onClick={() => void apply()}>Apply to join</button></div>
    </section>
  );
}

function FighterCard() {
  const [fid, setFid] = useState<string | null | undefined>(undefined);
  useEffect(() => { rpc("my_fighter_id").then(d => setFid(d || null), () => setFid(null)); }, []);
  return (
    <section className="card club-card">
      <h2>Fighter profile</h2>
      {fid === undefined ? <p className="muted small">Checking…</p> : fid ? (
        <div className="row-btns">
          <a className="button" href={`https://reddeerreavers.com/fighter.html?id=${encodeURIComponent(fid)}`} target="_blank" rel="noopener noreferrer">My fighter page</a>
          <Link className="button" to="/fighters">Edit my profile</Link>
        </div>
      ) : <>
        <p className="muted small">No BuhurtOS fighter profile is linked to this account yet. It puts you on the team page with your events, stats and fight history.</p>
        <div className="row-btns">
          <a className="button primary" href={`${BOS_URL}/team-manager?join=${encodeURIComponent(TEAM_SLUG)}`} target="_blank" rel="noopener noreferrer">Create my fighter profile</a>
          <a className="button" href={`${BOS_URL}/claim-profile`} target="_blank" rel="noopener noreferrer">Claim an existing one</a>
        </div>
      </>}
    </section>
  );
}

export function AlertsButton({ label }: { label: string }) {
  const [state, setState] = useState<"idle" | "busy" | "on" | "failed">(() => (pushSupported() && Notification.permission === "granted" ? "on" : "idle"));
  useEffect(() => { if (state === "on") void ensurePush(false); }, [state]);
  if (!pushSupported()) return <p className="muted small">This browser can't show notifications. On iPhone, add the app to your home screen first.</p>;
  if (Notification.permission === "denied") return <p className="muted small">Notifications are blocked for this app. Allow them in your browser's site settings.</p>;
  if (state === "on") return <p className="small">🔔 Notifications are on for this device.</p>;
  return (
    <div className="row-btns">
      <button type="button" disabled={state === "busy"} onClick={async () => { setState("busy"); setState((await ensurePush(true)) ? "on" : "failed"); }}>🔔 {label}</button>
      {state === "failed" && <span className="muted small">Notifications were not turned on.</span>}
    </div>
  );
}

export function InstallCard({ compact }: { compact?: boolean }) {
  const install = useInstall();
  const [hidden, setHidden] = useState(() => { try { return !!compact && localStorage.getItem("rdr-install-dismissed") === "1"; } catch { return false; } });
  if (hidden || install.kind === "installed" || install.kind === "none") return null;
  return (
    <div className="install">
      <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width="44" height="44" />
      <div>
        <b>The Reavers app on your home screen</b>
        <div className="muted small">Meetings, votes and practice one tap away, with no browser bars.</div>
        {install.kind === "prompt" ? <button type="button" className="primary" onClick={() => void install.install()}>Install the app</button>
          : <p className="small">On iPhone: tap the <b>Share</b> button in Safari, then <b>Add to Home Screen</b>. It opens full screen and keeps you signed in.</p>}
        {compact && <button type="button" className="ghost small-btn" onClick={() => { try { localStorage.setItem("rdr-install-dismissed", "1"); } catch { /* ignore */ } setHidden(true); }}>Not now</button>}
      </div>
    </div>
  );
}
