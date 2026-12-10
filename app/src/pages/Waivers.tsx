import { useCallback, useEffect, useMemo, useState } from "react";
import { counts, csvRows, receiptOf, ROLE_LABEL, ageOn, edmontonToday, type WaiverSignature, type WaiverVersion } from "../lib/waiver";
import { Empty, Loading, Modal, Page, Pill, dateLabel, downloadCsv, errorText, useCan, useStore, useTable, useToast } from "../ui";
import { SignedCopy, printCopy } from "./WaiverParts";

/** The open signing page, on whichever address the app is being used from (app.reddeerreavers.com or /app/). */
export const waiverLink = (kiosk = false) => `${window.location.href.split("#")[0]}#/waiver${kiosk ? "?kiosk=1" : ""}`;
export const PUBLIC_WAIVER = "https://reddeerreavers.com/waiver";

/** The signed copies this person can read (their own; everyone's for the executive), reloadable. */
function useSignatures() {
  const store = useStore();
  const [rows, setRows] = useState<WaiverSignature[] | null>(null);
  const [problem, setProblem] = useState("");
  const reload = useCallback(() => store.waiver.list().then(r => { setRows(r); setProblem(""); }, e => { setRows([]); setProblem(errorText(e)); }), [store]);
  useEffect(() => { void reload(); }, [reload]);
  return { rows, problem, reload };
}

/** This season's signed copy of the signed-in person, for the home page card. undefined while loading. */
export function useMyWaiver(): WaiverSignature | null | undefined {
  const store = useStore();
  const { rows } = useSignatures();
  const season = Number(edmontonToday().slice(0, 4));
  if (!rows) return undefined;
  return rows.find(r => r.user_id === store.session.userId && counts(r, season)) || null;
}

export function Waivers() {
  const store = useStore();
  const exec = useCan("records.view");
  const { rows, problem, reload } = useSignatures();
  const season = Number(edmontonToday().slice(0, 4));
  const mine = (rows || []).find(r => r.user_id === store.session.userId && counts(r, season));
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Page title={`Season ${season} waiver`} intro={exec
      ? "Everyone signs the club's waiver once a year before they fight, try a practice, marshal or watch from the side. Anyone can sign it on the public page, no account needed; every signed copy lands here. Health answers are for the executive and first aiders only."
      : "Sign the club's waiver once a year before you fight. Your health answers are seen only by the executive and first aiders."}>
      {problem && <p className="banner">{/PGRST20|42P01|does not exist/.test(problem) ? "The new waiver isn't set up on the server yet (migration 20261210000000). Until then nobody can sign online." : problem}</p>}
      {!rows ? <Loading /> : (
        <article className="card">
          {mine ? <>
            <p><Pill tone="done">Signed</Pill> You signed on {dateLabel(mine.signed_at)} (receipt {receiptOf(mine.id)}).</p>
            <p><button className="ghost" onClick={() => setOpen(mine.id)}>View or print my signed copy</button></p>
          </> : <>
            <p><Pill tone="overdue">Not signed</Pill> Sign this season's waiver before your next practice.</p>
            <p><a className="button primary" href={waiverLink()}>Sign the waiver</a></p>
          </>}
        </article>
      )}
      {exec && rows && <Register rows={rows} season={season} onOpen={setOpen} />}
      {exec && <Legacy />}
      {open && <CopyModal id={open} admin={exec} onClose={() => setOpen(null)} onVoided={() => { setOpen(null); void reload(); }} />}
    </Page>
  );
}

function Register({ rows, season, onOpen }: { rows: WaiverSignature[]; season: number; onOpen: (id: string) => void }) {
  const seasons = useMemo(() => [...new Set([season, ...rows.map(r => r.season)])].sort((a, b) => b - a), [rows, season]);
  const [pick, setPick] = useState(season);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"" | "minor" | "health" | "nomedia" | "hacsa" | "nohacsa" | "void">("");
  const toast = useToast();
  const inSeason = rows.filter(r => r.season === pick);
  const live = inSeason.filter(r => !r.voided_at);
  const shown = inSeason.filter(r => {
    if (only === "void" ? !r.voided_at : r.voided_at) return false;
    if (only === "minor" && !r.is_minor) return false;
    if (only === "health" && !r.health_flagged) return false;
    if (only === "nomedia" && r.media_consent) return false;
    if (only === "hacsa" && !r.hacsa_membership) return false;
    if (only === "nohacsa" && r.hacsa_membership) return false;
    const needle = q.trim().toLowerCase();
    return !needle || [r.full_name, r.email, r.phone, r.guardian_name, receiptOf(r.id)].some(v => (v || "").toLowerCase().includes(needle));
  });
  const today = edmontonToday();
  const copyLink = async (kiosk: boolean) => {
    try { await navigator.clipboard.writeText(kiosk ? waiverLink(true) : PUBLIC_WAIVER); toast("Link copied"); } catch { toast(kiosk ? waiverLink(true) : PUBLIC_WAIVER); }
  };

  return (
    <>
      <h2>Share the waiver</h2>
      <article className="card share-waiver">
        <p>Anyone can sign at <a href={PUBLIC_WAIVER} target="_blank" rel="noopener">reddeerreavers.com/waiver</a>, no account needed. Post it in Discord, put it on event pages, or make a QR code for the door under Website → QR codes.</p>
        <p className="inline-form">
          <button className="ghost" onClick={() => void copyLink(false)}>Copy the public link</button>
          <a className="button ghost" href={waiverLink(true)} target="_blank" rel="noopener">Open sign-in-at-the-door mode</a>
          <button className="ghost" onClick={() => void copyLink(true)}>Copy door-mode link</button>
        </p>
        <p className="muted small">Door mode is for a club tablet at practice: after each person signs it shows their receipt and clears the form for the next one.</p>
      </article>

      <h2>Signed waivers</h2>
      <div className="stats">
        <div className="stat"><span>Signed in {pick}</span><strong>{live.length}</strong></div>
        <button className={`stat${only === "minor" ? " picked" : ""}`} onClick={() => setOnly(o => o === "minor" ? "" : "minor")}><span>Under 18</span><strong>{live.filter(r => r.is_minor).length}</strong></button>
        <button className={`stat${only === "health" ? " picked" : ""}`} onClick={() => setOnly(o => o === "health" ? "" : "health")}><span>Health "yes" to check</span><strong>{live.filter(r => r.health_flagged).length}</strong></button>
        <button className={`stat${only === "nomedia" ? " picked" : ""}`} onClick={() => setOnly(o => o === "nomedia" ? "" : "nomedia")}><span>No photos or video</span><strong>{live.filter(r => !r.media_consent).length}</strong></button>
        <button className={`stat${only === "hacsa" ? " picked" : ""}`} onClick={() => setOnly(o => o === "hacsa" ? "" : "hacsa")}><span>Also signed HACSA's</span><strong>{live.filter(r => r.hacsa_membership).length}</strong></button>
      </div>
      <div className="inline-form no-print waiver-filters">
        <input type="search" placeholder="Search name, email, phone or receipt" value={q} onChange={e => setQ(e.target.value)} aria-label="Search signed waivers" />
        <select value={pick} onChange={e => setPick(Number(e.target.value))} aria-label="Season">{seasons.map(s => <option key={s} value={s}>{s}</option>)}</select>
        <select value={only} onChange={e => setOnly(e.target.value as typeof only)} aria-label="Show">
          <option value="">All signed</option><option value="minor">Under 18</option><option value="health">Health "yes"</option>
          <option value="nomedia">No photos or video</option><option value="hacsa">Signed HACSA's waiver</option><option value="nohacsa">Not signed HACSA's</option><option value="void">Voided</option>
        </select>
        <button className="ghost" onClick={() => downloadCsv(`reavers-waivers-${pick}.csv`, csvRows(inSeason, false))}>Spreadsheet</button>
        <button className="ghost" onClick={() => downloadCsv(`reavers-waivers-${pick}-with-health.csv`, csvRows(inSeason, true))} title="Includes health notes: keep it private">Spreadsheet with health notes</button>
      </div>
      {shown.length === 0 ? <Empty>{inSeason.length ? "Nobody matches." : "Nobody has signed this season yet."}</Empty> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Participant</th><th>Signed</th><th>As</th><th>Emergency contact</th><th>Health</th><th>Photos</th><th>HACSA</th><th aria-label="Actions" /></tr></thead>
            <tbody>{shown.map(r => (
              <tr key={r.id}>
                <td data-label="Participant">{r.full_name}
                  <small className="muted block">{r.is_minor ? `Age ${ageOn(r.date_of_birth, today)} · guardian ${r.guardian_name} ${r.guardian_phone || ""}` : r.phone || r.email}</small></td>
                <td data-label="Signed">{dateLabel(r.signed_at)}<small className="muted block">{receiptOf(r.id)} · {r.source === "app" ? "app" : "public page"}</small></td>
                <td data-label="As">{ROLE_LABEL[r.role] || r.role}</td>
                <td data-label="Emergency">{r.emergency_name} <a href={`tel:${r.emergency_phone.replace(/[^\d+]/g, "")}`}>{r.emergency_phone}</a></td>
                <td data-label="Health">{r.health_flagged ? <><Pill tone="soon">Check</Pill> <small className="block">{r.health_notes}</small></> : <span className="muted">no flags</span>}</td>
                <td data-label="Photos">{r.media_consent ? "Yes" : <Pill tone="overdue">No</Pill>}</td>
                <td data-label="HACSA">{r.hacsa_membership ? <Pill tone="done">Signed</Pill> : <span className="muted">no</span>}</td>
                <td className="row-actions"><button className="ghost" onClick={() => onOpen(r.id)}>Open copy</button></td>
              </tr>))}</tbody>
          </table>
        </div>)}
    </>
  );
}

function CopyModal({ id, admin, onClose, onVoided }: { id: string; admin: boolean; onClose: () => void; onVoided: () => void }) {
  const store = useStore();
  const toast = useToast();
  const [data, setData] = useState<{ signature: WaiverSignature; version: WaiverVersion } | null | undefined>(undefined);
  const [reason, setReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  useEffect(() => { store.waiver.get(id).then(setData, e => { setData(null); toast(errorText(e), true); }); }, [id, store, toast]);
  return (
    <Modal title="Signed waiver" onClose={onClose}>
      {data === undefined ? <Loading /> : !data ? <p>That signed copy couldn't be opened.</p> : <>
        <div className="form-actions no-print"><button className="primary" onClick={printCopy}>Print or save as PDF</button></div>
        <SignedCopy signature={data.signature} version={data.version} admin={admin} />
        {admin && !data.signature.voided_at && (
          <div className="no-print void-box">
            {!voiding ? <button className="ghost" onClick={() => setVoiding(true)}>Void this waiver…</button> : (
              <form className="inline-form" onSubmit={async e => {
                e.preventDefault();
                try { await store.waiver.voidIt(id, reason); toast("Waiver voided. Ask them to sign again."); onVoided(); } catch (err) { toast(errorText(err), true); }
              }}>
                <input required placeholder="Why? (wrong person, wrong details, signed twice…)" value={reason} onChange={e => setReason(e.target.value)} aria-label="Reason for voiding" />
                <button className="danger">Void</button>
              </form>)}
            <p className="muted small">Voiding keeps the copy on record but it no longer counts; the person signs again.</p>
          </div>)}
      </>}
    </Modal>
  );
}

/** The short waiver members signed in the app before December 2026, kept read-only. */
function Legacy() {
  const { rows } = useTable("waivers");
  if (!rows || rows.length === 0) return null;
  return (
    <details className="card legacy-waivers">
      <summary>Older in-app waivers ({rows.length}), signed on the short form used before December 2026</summary>
      <p className="muted small">These people should sign the new waiver for this season.</p>
      <ul className="list">{rows.map(w => <li key={w.id}>{w.full_name} · {w.season} · signed {dateLabel(w.signed_at)}{w.is_minor ? ` · minor, guardian ${w.guardian_name}` : ""}</li>)}</ul>
    </details>
  );
}
