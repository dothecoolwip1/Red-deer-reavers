import { useState, type FormEvent } from "react";
import { supabase } from "../../data/supabase";
import { INTERESTS, MIN_PASSWORD, looksLikeEmail, rpc, words } from "../../data/club";

// Signing in, creating an account and resetting a password. ONE account: this is the same Supabase Auth project as BuhurtOS, so creating
// an account here creates the BuhurtOS account itself, and an existing BuhurtOS account signs in unchanged.

/** Where Supabase sends people back after Google, an email link or a reset: this page, without any #/route. */
const here = () => window.location.href.split("#")[0].split("?")[0];

type Tab = "signin" | "signup" | "forgot";

export function SignIn({ note, onDemo }: { note?: string; onDemo: () => void }) {
  const [tab, setTab] = useState<Tab>("signin");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(note ? { text: note, bad: true } : null);
  const say = (text: string, bad = false) => setMsg({ text, bad });
  const go = (t: Tab) => { setTab(t); setMsg(null); };
  return (
    <div className="center">
      <div className="signin card">
        <img src={`${import.meta.env.BASE_URL}crest.png`} alt="" width="64" height="64" />
        <h1>Reavers app</h1>
        <p>Everything for Red Deer Reavers members in one place: meetings and votes, your membership, practice, fighter profiles, and the club's back office.</p>
        <div className="seg" role="group" aria-label="Account">
          <button type="button" aria-pressed={tab === "signin"} onClick={() => go("signin")}>Sign in</button>
          <button type="button" aria-pressed={tab === "signup"} onClick={() => go("signup")}>Create account</button>
          <button type="button" aria-pressed={tab === "forgot"} onClick={() => go("forgot")}>Forgot password</button>
        </div>
        {tab === "signin" && <SignInPanel say={say} />}
        {tab === "signup" && <SignUpPanel say={say} />}
        {tab === "forgot" && <ForgotPanel say={say} />}
        {msg && <p className={msg.bad ? "error" : "ok-text"} role={msg.bad ? "alert" : "status"}>{msg.text}</p>}
        <p className="muted small">One account for the Reavers and BuhurtOS: if you already use BuhurtOS, sign in with that.</p>
        <button className="ghost" onClick={onDemo}>Look around with sample data</button>
      </div>
    </div>
  );
}

function SignInPanel({ say }: { say: (t: string, bad?: boolean) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const oauth = async (provider: "google" | "discord") => {
    const { error } = await supabase().auth.signInWithOAuth({ provider, options: { redirectTo: here() } });
    if (error) say(words(error), true);
  };
  async function withPassword(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) { say("Enter your email and password, or use Google or an email code.", true); return; }
    setBusy(true);
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) say(words(error), true);
  }
  async function sendCode() {
    if (!looksLikeEmail(email)) { say("Enter your email address above first.", true); return; }
    setBusy(true);
    // Existing accounts only: new people use "Create account" so they choose a password and confirm their email.
    const { error } = await supabase().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    setBusy(false);
    if (error && error.code !== "otp_disabled" && error.code !== "user_not_found" && error.status !== 422 && error.status !== 400) { say(words(error), true); return; }
    setCodeSent(true);
    say("If that address has an account, a 6-digit code is on its way. Enter it below. New here? Use \"Create account\".");
  }
  async function verify() {
    if (!code.trim()) { say("Enter the code from the email.", true); return; }
    setBusy(true);
    const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ""), type: "email" });
    setBusy(false);
    if (error) say(words(error), true);
  }
  return (
    <>
      <button className="primary wide" onClick={() => void oauth("google")}>Continue with Google</button>
      <button className="wide" onClick={() => void oauth("discord")}>Continue with Discord</button>
      <form className="form" onSubmit={withPassword}>
        <label><span>Email</span><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button className="wide" disabled={busy}>{busy ? "Signing in…" : "Sign in with email"}</button>
        <button type="button" className="ghost" disabled={busy} onClick={() => void sendCode()}>Email me a sign-in code instead</button>
        {codeSent && <div className="inline-form">
          <input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Code from the email" value={code} onChange={e => setCode(e.target.value)} />
          <button type="button" disabled={busy} onClick={() => void verify()}>Sign in</button>
        </div>}
      </form>
    </>
  );
}

function SignUpPanel({ say }: { say: (t: string, bad?: boolean) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  async function create(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) { say("Enter your name.", true); return; }
    if (!looksLikeEmail(email)) { say("Enter a valid email address.", true); return; }
    if (pw.length < MIN_PASSWORD) { say(`Use at least ${MIN_PASSWORD} characters for your password.`, true); return; }
    if (pw.length > 72) { say("Use at most 72 characters for your password.", true); return; }
    if (pw !== pw2) { say("The two passwords do not match.", true); return; }
    setBusy(true);
    const { data, error } = await supabase().auth.signUp({ email: email.trim(), password: pw, options: { emailRedirectTo: here(), data: { full_name: name.trim() } } });
    setBusy(false);
    if (error) { say(words(error), true); return; }
    if (data.session) return;   // signed in straight away (email confirmation off): the app carries on
    // The same answer for a new address and one that already has an account (no enumeration).
    setSent(true);
    say(`Check your email (${email.trim()}). Open the confirmation link on this device, or enter the code below. If you already have a BuhurtOS account with this email, no new account is made: sign in instead, or reset your password.`);
  }
  async function verify() {
    setBusy(true);
    const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ""), type: "signup" });
    setBusy(false);
    if (error) say(words(error), true);
  }
  async function resend() {
    setBusy(true);
    const { error } = await supabase().auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: here() } });
    setBusy(false);
    if (error && error.code !== "over_email_send_rate_limit") say(words(error), true);
    else say("If that address is waiting for confirmation, the email is on its way again (or was sent a moment ago).");
  }
  if (sent) return (
    <div className="form">
      <label><span>Code from the email</span><input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} /></label>
      <button className="primary wide" disabled={busy || !code.trim()} onClick={() => void verify()}>Confirm my account</button>
      <button className="ghost" disabled={busy} onClick={() => void resend()}>Send the email again</button>
    </div>);
  return (
    <form className="form" onSubmit={create}>
      <label><span>Your name</span><input autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <label><span>Email</span><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label><span>Password (at least {MIN_PASSWORD} characters)</span><input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
      <label><span>Password again</span><input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></label>
      <button className="primary wide" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
    </form>
  );
}

function ForgotPanel({ say }: { say: (t: string, bad?: boolean) => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!looksLikeEmail(email)) { say("Enter a valid email address.", true); return; }
    setBusy(true);
    const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: here() + "?reset=1" });
    setBusy(false);
    // Supabase limits emails per ADDRESS; answering "too soon" differently would reveal that the address has an account.
    if (error && error.code !== "over_email_send_rate_limit") { say(words(error), true); return; }
    setSent(true);
    say("If that address has an account, a reset email is on its way. Open its link on this device, or enter the code below.");
  }
  async function verify() {
    setBusy(true);
    const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ""), type: "recovery" });
    setBusy(false);
    if (error) say(words(error), true);
    else { try { sessionStorage.setItem("rdr-recovery", "1"); } catch { /* ignore */ } window.location.reload(); }
  }
  return (
    <form className="form" onSubmit={send}>
      <label><span>Email</span><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <button className="primary wide" disabled={busy}>Send me a reset email</button>
      {sent && <div className="inline-form">
        <input inputMode="numeric" autoComplete="one-time-code" placeholder="Code from the email" aria-label="Code from the email" value={code} onChange={e => setCode(e.target.value)} />
        <button type="button" disabled={busy || !code.trim()} onClick={() => void verify()}>Continue</button>
      </div>}
    </form>
  );
}

/** After a reset link or code: choose the new password. */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (pw.length < MIN_PASSWORD) { setErr(`Use at least ${MIN_PASSWORD} characters.`); return; }
    if (pw !== pw2) { setErr("The two passwords do not match."); return; }
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { setErr(words(error)); return; }
    onDone();
  }
  return (
    <div className="center">
      <form className="signin card form" onSubmit={save}>
        <h1>Choose a new password</h1>
        <p className="muted small">It works here and on BuhurtOS.</p>
        <label><span>New password</span><input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
        <label><span>New password again</span><input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary wide" disabled={busy}>Save password</button>
      </form>
    </div>
  );
}

/** BuhurtOS's own first-sign-in step (complete_my_profile), once per account. */
export function ProfileSetup({ suggested, onDone }: { suggested: string; onDone: () => void }) {
  const [name, setName] = useState(suggested);
  const [picks, setPicks] = useState<string[]>(["fighter"]);
  const [city, setCity] = useState("Red Deer");
  const [region, setRegion] = useState("Alberta");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (name.trim().length < 2) { setErr("Enter your name."); return; }
    if (!picks.length) { setErr("Choose at least one."); return; }
    setBusy(true);
    try { await rpc("complete_my_profile", { p_name: name.trim(), p_interests: picks, p_city: city.trim() || null, p_region: region.trim() || null, p_country: "Canada" }); onDone(); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <div className="center">
      <form className="signin card form" onSubmit={save}>
        <h1>Set up your account</h1>
        <p className="muted small">One quick step for your BuhurtOS account. Next: join the Red Deer Reavers.</p>
        <label><span>Your name (shown to the club executive and team captains)</span><input maxLength={80} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
        <fieldset className="plain"><legend>How do you take part?</legend>
          {INTERESTS.map(([k, label]) => <label key={k} className="check"><input type="checkbox" checked={picks.includes(k)} onChange={e => setPicks(e.target.checked ? [...picks, k] : picks.filter(p => p !== k))} /><span>{label}</span></label>)}
        </fieldset>
        <label><span>City (optional)</span><input maxLength={80} value={city} onChange={e => setCity(e.target.value)} /></label>
        <label><span>Province (optional)</span><input maxLength={80} value={region} onChange={e => setRegion(e.target.value)} /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary wide" disabled={busy}>Continue</button>
      </form>
    </div>
  );
}
