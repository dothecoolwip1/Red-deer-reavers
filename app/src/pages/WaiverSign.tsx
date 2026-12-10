import { useEffect, useMemo, useState } from "react";
import { SITE_URL } from "../data/config";
import { isMissingSetup, supabase } from "../data/supabase";
import { liveWaiver } from "../data/waiver";
import {
  HACSA_LABEL, ROLE_LABEL, edmontonToday, emptyForm, initialsOf, isMinor, payload, problem, sectionsFor,
  type SignResult, type WaiverForm, type WaiverRole, type WaiverSignature, type WaiverVersion
} from "../lib/waiver";
import { Loading, errorText } from "../ui";
import { SignaturePad, SignedCopy, printCopy } from "./WaiverParts";

/**
 * The open waiver page (app/#/waiver, and reddeerreavers.com/waiver): anyone signs, no account needed: walk-ups, people
 * trying a practice, spectators, volunteers and members. A parent or guardian signs for anyone under 18. The signed copy
 * is saved for the executive (Safety → Waiver in the app) and shown here to print or save as a PDF.
 * `?kiosk=1` (a tablet at the door) offers "Next person" after each signature and clears the form.
 */
export function WaiverSign() {
  const api = useMemo(() => liveWaiver(supabase), []);
  const [version, setVersion] = useState<WaiverVersion | null | undefined>(undefined);
  const [setupProblem, setSetupProblem] = useState("");
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  const [form, setForm] = useState<WaiverForm>(emptyForm());
  const [trap, setTrap] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ result: SignResult; copy: WaiverSignature } | null>(null);
  const [padKey, setPadKey] = useState(0);
  const kiosk = /[?&]kiosk=1/.test(window.location.hash);
  const today = edmontonToday();
  const minor = isMinor(form.date_of_birth, today);

  useEffect(() => {
    document.title = "Sign the waiver · Red Deer Reavers";
    api.current().then(v => { setVersion(v); if (v?.hacsa) setForm(f => ({ ...f, hacsa: true })); if (!v) setSetupProblem("Online waivers aren't switched on yet. Please sign a paper waiver at practice."); },
      e => { setVersion(null); setSetupProblem(isMissingSetup(e) ? "Online waivers aren't switched on yet. Please sign a paper waiver at practice." : "Couldn't load the waiver. Check your connection and reload the page."); });
    // Signed in to the app? Fill in their name and email; their copy is also linked to their account.
    if (!kiosk) supabase().auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      if (!u) return;
      const name = String(u.user_metadata?.full_name || u.user_metadata?.name || "");
      setMe({ name, email: u.email || "" });
      setForm(f => ({ ...f, full_name: f.full_name || name, email: f.email || u.email || "" }));
    }, () => undefined);
  }, [api, kiosk]);

  const set = <K extends keyof WaiverForm>(k: K, v: WaiverForm[K]) => setForm(f => ({ ...f, [k]: v }));
  const signer = minor ? form.guardian_name : form.full_name;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!version) return;
    const why = problem(form, version.body, today);
    if (why) { setError(why); return; }
    setError(""); setBusy(true);
    try {
      const sent = payload(form, version, today, trap);
      const result = await api.sign(sent);
      const copy = {
        ...sent, ...form, id: result.id, version_id: version.id, waiver_sha256: result.waiver_sha256, season: Number(today.slice(0, 4)),
        user_id: null, source: me ? "app" : "website", is_minor: result.is_minor,
        hacsa_version_id: form.hacsa && version.hacsa ? version.hacsa.id : null, hacsa_sha256: result.hacsa_sha256 || null, hacsa_membership: result.hacsa_membership || null,
        address: form.hacsa ? form.address : null, postal_code: form.hacsa ? form.postal_code.toUpperCase() : null, health_answers: sent.health_answers, initials: sent.initials,
        health_flagged: Object.values(sent.health_answers).some(Boolean), media_consent: !!form.media_consent, ip_address: null, user_agent: null,
        signed_at: result.signed_at, voided_at: null, void_reason: null
      } as unknown as WaiverSignature;
      setDone({ result, copy });
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(errorText(err));
    } finally { setBusy(false); }
  }

  function next() {
    setDone(null); setForm({ ...emptyForm(), hacsa: !!version?.hacsa }); setError(""); setPadKey(k => k + 1); window.scrollTo({ top: 0 });
  }

  const appHome = `${window.location.href.split("#")[0]}#/`;

  return (
    <div className="public-pay waiver-page">
      <header className="public-head no-print">
        <a className="brand" href={SITE_URL}><img src={`${import.meta.env.BASE_URL}crest.png`} alt="" width="40" height="40" /> Red Deer Reavers</a>
      </header>
      <section className="page">
        {done && version ? (
          <>
            <div className="banner good no-print" role="status">
              <strong>Signed. Thank you{done.copy.is_minor ? "" : `, ${done.copy.full_name.split(" ")[0]}`}!</strong> Your receipt number is <strong>{done.result.receipt}</strong>.
              The club has its copy{me ? " and it's on your app account" : ""}. Keep your own: print it or save it as a PDF below.
            </div>
            <div className="form-actions no-print waiver-done-actions">
              <button className="primary" onClick={printCopy}>Print or save as PDF</button>
              {kiosk ? <button onClick={next}>Next person</button> : <button className="ghost" onClick={next}>Sign for someone else</button>}
              {me && !kiosk && <a className="button ghost" href={appHome}>Back to the app</a>}
            </div>
            <SignedCopy signature={done.copy} version={version} />
          </>
        ) : (
          <>
            <header className="page-head"><div>
              <h1>Sign the waiver</h1>
              <p className="intro">Everyone who fights, tries a practice, marshals, volunteers or watches from the side signs this once a year before they take part. It takes about 5 minutes on your phone. Under 18? A parent or legal guardian fills it in and signs.</p>
            </div></header>
            {me && <p className="banner good">Signed in as {me.name || me.email}. Your signed copy will also be saved to your app account.</p>}
            {setupProblem && <p className="banner">{setupProblem}</p>}
            {version === undefined ? <Loading /> : version && (
              <form className="form waiver-form" onSubmit={submit} noValidate>
                <p className="waiver-warning" role="note">{minor ? version.body.minor_warning : version.body.warning}</p>

                <fieldset className="card">
                  <legend>1. The participant</legend>
                  <div className="grid">
                    <label className="wide"><span>Taking part as *</span>
                      <select value={form.role} onChange={e => set("role", e.target.value as WaiverRole)}>
                        {(Object.keys(ROLE_LABEL) as WaiverRole[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select></label>
                    <label><span>Full legal name *</span><input autoComplete="name" value={form.full_name} onChange={e => set("full_name", e.target.value)} required /></label>
                    <label><span>Date of birth *</span><input type="date" max={today} value={form.date_of_birth} onChange={e => set("date_of_birth", e.target.value)} required /></label>
                    <label><span>Email{minor ? "" : " (or phone) *"}</span><input type="email" autoComplete="email" value={form.email} onChange={e => set("email", e.target.value)} /></label>
                    <label><span>Phone{minor ? "" : " (or email) *"}</span><input type="tel" autoComplete="tel" value={form.phone} onChange={e => set("phone", e.target.value)} /></label>
                    <label><span>Town or city</span><input autoComplete="address-level2" value={form.city} onChange={e => set("city", e.target.value)} /></label>
                  </div>
                  {minor && <p className="banner">The participant is under 18, so a parent or legal guardian must complete and sign the rest of this form.</p>}
                </fieldset>

                {minor && (
                  <fieldset className="card">
                    <legend>2. Parent or legal guardian</legend>
                    <div className="grid">
                      <label><span>Parent or guardian's full name *</span><input value={form.guardian_name} onChange={e => set("guardian_name", e.target.value)} /></label>
                      <label><span>Relationship</span><input placeholder="Mother, father, legal guardian…" value={form.guardian_relationship} onChange={e => set("guardian_relationship", e.target.value)} /></label>
                      <label><span>Phone *</span><input type="tel" value={form.guardian_phone} onChange={e => set("guardian_phone", e.target.value)} /></label>
                      <label><span>Email</span><input type="email" value={form.guardian_email} onChange={e => set("guardian_email", e.target.value)} /></label>
                      <label className="wide"><span>Participant: type your own name to show you understand the risks and will follow the safety rules</span>
                        <input value={form.minor_ack_name} onChange={e => set("minor_ack_name", e.target.value)} /></label>
                    </div>
                  </fieldset>
                )}

                <fieldset className="card">
                  <legend>{minor ? "3" : "2"}. Emergency contact</legend>
                  <p className="muted small">Someone who isn't taking part with you, who we can call if you're hurt.</p>
                  <div className="grid">
                    <label><span>Name *</span><input value={form.emergency_name} onChange={e => set("emergency_name", e.target.value)} /></label>
                    <label><span>Relationship</span><input value={form.emergency_relationship} onChange={e => set("emergency_relationship", e.target.value)} /></label>
                    <label><span>Phone *</span><input type="tel" value={form.emergency_phone} onChange={e => set("emergency_phone", e.target.value)} /></label>
                  </div>
                </fieldset>

                <fieldset className="card">
                  <legend>{minor ? "4" : "3"}. Health questions{minor ? " (about the participant)" : ""}</legend>
                  <p className="muted small">Only the club's executive, and first aiders in an emergency, see these answers. A "yes" doesn't stop you taking part; a coach will talk with you before you spar.</p>
                  <ol className="health-list">
                    {version.body.medical_questions.map(q => (
                      <li key={q.key}>
                        <span id={`hq-${q.key}`}>{q.text}</span>
                        <span className="yes-no" role="radiogroup" aria-labelledby={`hq-${q.key}`}>
                          <label><input type="radio" name={`hq-${q.key}`} checked={form.health_answers[q.key] === true} onChange={() => set("health_answers", { ...form.health_answers, [q.key]: true })} /> Yes</label>
                          <label><input type="radio" name={`hq-${q.key}`} checked={form.health_answers[q.key] === false} onChange={() => set("health_answers", { ...form.health_answers, [q.key]: false })} /> No</label>
                        </span>
                      </li>
                    ))}
                  </ol>
                  <label><span>Details of any "yes", allergies or medication a first aider should know{version.body.medical_questions.some(q => form.health_answers[q.key]) ? " *" : ""}</span>
                    <textarea rows={2} value={form.health_notes} onChange={e => set("health_notes", e.target.value)} /></label>
                  <label className="check-line"><input type="checkbox" checked={form.fitness_confirmed} onChange={e => set("fitness_confirmed", e.target.checked)} />
                    <span>I confirm the answers are true and that {minor ? "the participant is" : "I am"} fit to take part, as set out in section 6 below. *</span></label>
                </fieldset>

                <fieldset className="card waiver-text">
                  <legend>{minor ? "5" : "4"}. The agreement: read it, and initial the sections marked</legend>
                  <h2>{minor ? version.body.minor_title : version.body.title}</h2>
                  {sectionsFor(version.body, minor).map(sec => (
                    <section key={sec.key} className="waiver-section">
                      <h3>{sec.heading}</h3>
                      {sec.body.map((t, i) => <p key={i}>{t}</p>)}
                      {sec.initial && (
                        <label className="initials"><span>{signer ? `${signer.split(" ")[0]}'s initials` : "Initials"} *</span>
                          <input value={form.initials[sec.key] || ""} maxLength={5} placeholder={signer ? initialsOf(signer) : ""} autoCapitalize="characters"
                            onChange={e => set("initials", { ...form.initials, [sec.key]: e.target.value })} aria-label={`Initials for ${sec.heading}`} /></label>
                      )}
                      {sec.key === "media" && (
                        <div className="yes-no media-choice" role="radiogroup" aria-label="Photos and video">
                          <label><input type="radio" name="media" checked={form.media_consent === true} onChange={() => set("media_consent", true)} /> Yes, the club may use photos and video of {minor ? "my child" : "me"}</label>
                          <label><input type="radio" name="media" checked={form.media_consent === false} onChange={() => set("media_consent", false)} /> No, please don't feature {minor ? "my child" : "me"}</label>
                        </div>
                      )}
                    </section>
                  ))}
                </fieldset>

                {version.hacsa && (
                  <fieldset className="card hacsa-box">
                    <legend>{minor ? "6" : "5"}. HACSA waiver (optional)</legend>
                    <p>{version.hacsa.body.intro}</p>
                    <label className="check-line"><input type="checkbox" checked={form.hacsa} onChange={e => set("hacsa", e.target.checked)} />
                      <span>Also sign HACSA's Liability Waiver now{form.role === "fighter" ? " (fighters who compete need it)" : ""}</span></label>
                    {form.hacsa && <>
                      <p><a className="button ghost" href={version.hacsa.body.document_url} target="_blank" rel="noopener">Read HACSA's Liability Waiver (PDF) ↗</a>
                        {" "}<a href={version.hacsa.body.policies_url} target="_blank" rel="noopener">HACSA policies ↗</a></p>
                      <p className="muted small">In short:</p>
                      <ul className="hacsa-summary">{version.hacsa.body.summary.map(t => <li key={t}>{t}</li>)}</ul>
                      <p className="muted small">{version.hacsa.body.summary_note}</p>
                      <div className="grid">
                        {minor ? <p className="wide muted small">HACSA membership type: {HACSA_LABEL.minor}. The parent or guardian signs for HACSA too.</p> : (
                          <label><span>HACSA membership type *</span>
                            <select value={form.hacsa_membership} onChange={e => set("hacsa_membership", e.target.value as WaiverForm["hacsa_membership"])}>
                              <option value="">Choose…</option>
                              {version.hacsa.body.membership_options.filter(o => o.key !== "minor").map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                            </select></label>)}
                        <label className="wide"><span>Participant's street address *</span><input autoComplete="street-address" value={form.address} onChange={e => set("address", e.target.value)} /></label>
                        <label><span>Postal code *</span><input autoComplete="postal-code" value={form.postal_code} onChange={e => set("postal_code", e.target.value)} /></label>
                      </div>
                      <label className="check-line"><input type="checkbox" checked={form.hacsa_agree} onChange={e => set("hacsa_agree", e.target.checked)} />
                        <span>{version.hacsa.body.acknowledgement} *</span></label>
                    </>}
                  </fieldset>
                )}

                <fieldset className="card">
                  <legend>{(minor ? 6 : 5) + (version.hacsa ? 1 : 0)}. Sign</legend>
                  <label className="check-line"><input type="checkbox" checked={form.agree} onChange={e => set("agree", e.target.checked)} />
                    <span>I have read and understood this whole agreement{minor ? " on behalf of my child and myself" : ""}, I know I am giving up legal rights, and I agree to it.{form.hacsa ? " My signature below signs both the Club's waiver and HACSA's." : ""} *</span></label>
                  <label><span>{minor ? "Parent or guardian: type your full name *" : "Type your full name *"}</span>
                    <input className="signature" value={form.signed_name} onChange={e => set("signed_name", e.target.value)} placeholder={signer} /></label>
                  <div><span className="muted small">{minor ? "Parent or guardian: draw your signature *" : "Draw your signature *"}</span>
                    <SignaturePad key={padKey} label="Signature box" onChange={png => set("signature_png", png)} /></div>
                  <p className="muted small">Date: {new Intl.DateTimeFormat("en-CA", { dateStyle: "long" }).format(new Date(`${today}T12:00:00`))}. Your signature, the time and your browser's details are saved with your copy.</p>
                  <label className="trap" aria-hidden="true">Leave this empty <input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label>
                  {error && <p className="error" role="alert">{error}</p>}
                  <div className="form-actions"><button className="primary" disabled={busy}>{busy ? "Saving…" : "Sign the waiver"}</button></div>
                </fieldset>
                <p className="muted small">Questions, or want a paper copy instead? Ask a coach at practice or email <a href="mailto:info@reddeerreavers.com">info@reddeerreavers.com</a>. How we keep your information: <a href={`${SITE_URL}privacy.html`}>privacy policy</a>.</p>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
