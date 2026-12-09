import { useCallback, useEffect, useState } from "react";
import { BOS_URL, DUES, MEMBERSHIP, dateText, downloadCsvFile, money, rpc, type Row } from "../../data/club";
import { Modal, Page, Pill, useAction } from "../../ui";
import { useClub } from "./ClubContext";
import { execBlock } from "./ExecMeetings";

// The yearly club membership: applications to approve, who can vote, and each member's yearly fee (club_member_roster, set_club_dues,
// set_club_membership_status). Monthly dues paid through Square are on the Dues page; this is the AGM membership record.

const FILTERS: [string, string][] = [["all", "All"], ["eligible", "Can vote"], ["not_eligible", "Cannot vote"], ["paid", "Fee paid / waived"], ["unpaid", "Fee unpaid"], ["pending", "Pending"], ["active", "Active"]];

export function ClubMembers() {
  const club = useClub();
  const run = useAction();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [duesFor, setDuesFor] = useState<Row | null>(null);
  const yearNo = club.overview?.current_year;
  const waived = !!club.year?.fee_waived;
  const load = useCallback(async () => {
    if (!club.team) return;
    try {
      const [roster, links] = await Promise.all([
        rpc("club_member_roster", { p_team: club.team.id, p_year: yearNo }, "Could not load the members list."),
        rpc("club_member_profile_links", { p_team: club.team.id, p_year: yearNo }).catch(() => [])]);
      const fid: Record<string, string> = {};
      (links || []).forEach((x: Row) => { if (x.fighter_id) fid[x.membership_id] = x.fighter_id; });
      setRows((roster || []).map((r: Row) => ({ ...r, fighter_id: fid[r.membership_id] || null }))); setErr("");
    } catch (e) { setErr((e as Error).message); }
  }, [club.team, yearNo]);
  useEffect(() => { void load(); }, [load]);
  const block = execBlock(club);
  const satisfied = (s: string) => waived || s !== "unpaid";
  const keep = (r: Row) => {
    if (q.trim() && !`${r.full_name} ${r.discord_name || ""} ${r.email || ""}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    switch (filter) {
      case "eligible": return r.eligible;
      case "not_eligible": return !r.eligible && r.status !== "removed";
      case "paid": return r.status !== "removed" && satisfied(r.dues_status);
      case "unpaid": return r.status !== "removed" && !satisfied(r.dues_status);
      case "pending": return r.status === "pending";
      case "active": return r.status === "active";
      default: return true;
    }
  };
  async function approve(r: Row) {
    if (!window.confirm(`Approve ${r.full_name} as an active ${yearNo} member?`)) return;
    if (await run(() => rpc("set_club_membership_status", { p_membership: r.membership_id, p_status: "active", p_note: null }), `${r.full_name} approved.`)) { await load(); await club.reload(); }
  }
  const live = (rows || []).filter(r => r.status !== "removed");
  const tile = (n: number, label: string, f: string, tone = "") => <button type="button" className={`stat ${tone}`} aria-pressed={filter === f} onClick={() => setFilter(f)}><strong>{n}</strong><span>{label}</span></button>;
  return (
    <Page title="Membership" intro={`Applications, voting eligibility and the ${yearNo || "yearly"} membership fee. Monthly practice dues are on the Dues page.`}
      actions={rows && live.length ? <button onClick={() => downloadCsvFile(`reavers-members-${yearNo}.csv`, ["Member", "Membership", `${yearNo} fee`, "Can vote", "Why not", "Executive role"],
        [...live].sort((x, y) => x.full_name.localeCompare(y.full_name)).map(r => [r.full_name, MEMBERSHIP[r.status], waived && r.dues_status === "unpaid" ? "Fee waived" : DUES[r.dues_status], r.eligible ? "yes" : "no", (r.reasons || []).join("; "), (r.offices || []).join(", ")]))}>
        Download CSV ({live.length})</button> : undefined}>
      {block || (err ? <p className="error">{err}</p> : !rows ? <p className="muted">Loading members…</p> : <>
        <div className="stats">
          {tile(live.length, "Total members", "all")}
          {tile(live.filter(r => r.status === "active").length, "Active", "active")}
          {tile(rows.filter(r => r.eligible).length, "Can vote", "eligible")}
          {tile(live.filter(r => satisfied(r.dues_status)).length, waived ? "Fee waived / paid" : "Fee paid", "paid")}
          {tile(live.filter(r => (r.status === "active" || r.status === "pending") && !satisfied(r.dues_status)).length, "Fee outstanding", "unpaid")}
          {tile(live.filter(r => r.status === "pending").length, "Pending applications", "pending", live.some(r => r.status === "pending") ? "warn" : "")}
        </div>
        {waived && <p className="muted small">The {yearNo} membership fee is waived: nobody owes it this year.</p>}
        <div className="toolbar">
          <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Show">{FILTERS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input type="search" placeholder="Find a member" aria-label="Find a member" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        {!rows.length ? <p className="empty">Nobody has applied for {yearNo} yet.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Member</th><th>Membership</th><th>{yearNo} fee</th><th>Voting</th><th /></tr></thead>
            <tbody>{rows.filter(keep).map(r => (
              <tr key={r.membership_id}>
                <td data-label="Member">{r.fighter_id ? <a href={`${BOS_URL}/fighters/${encodeURIComponent(r.fighter_id)}`} target="_blank" rel="noopener noreferrer"><b>{r.full_name}</b></a> : <b>{r.full_name}</b>}
                  {r.offices?.length > 0 && <small className="block muted">{r.offices.join(", ")}</small>}</td>
                <td data-label="Membership"><Pill tone={r.status === "active" ? "done" : r.status === "pending" ? "soon" : ""}>{MEMBERSHIP[r.status]}</Pill></td>
                <td data-label="Fee"><Pill tone={waived && r.dues_status === "unpaid" ? "later" : r.dues_status === "unpaid" ? "soon" : "done"}>{waived && r.dues_status === "unpaid" ? "Fee waived" : DUES[r.dues_status]}</Pill></td>
                <td data-label="Voting"><Pill tone={r.eligible ? "done" : "overdue"}>{r.eligible ? "Can vote" : "Cannot vote"}</Pill>{!r.eligible && r.reasons?.length > 0 && <small className="block muted">{r.reasons.join(" · ")}</small>}</td>
                <td className="row-actions">
                  {club.overview?.can_change_dues && <button onClick={() => setDuesFor(r)} aria-label={`Change the fee for ${r.full_name}`}>Fee</button>}
                  {club.overview?.can_change_dues && r.status === "pending" && <button className="primary" onClick={() => void approve(r)} aria-label={`Approve ${r.full_name}`}>Approve</button>}
                </td>
              </tr>))}
            </tbody></table></div>)}
        {rows.length > 0 && !rows.filter(keep).length && <p className="empty">Nobody matches.</p>}
        <p className="muted small">Executive roles are assigned in BuhurtOS (club page › Executive).</p>
        {duesFor && <DuesDialog r={duesFor} yearNo={yearNo} waived={waived} onClose={() => setDuesFor(null)} onSaved={async () => { setDuesFor(null); await load(); }} />}
      </>)}
    </Page>
  );
}

function DuesDialog({ r, yearNo, waived, onClose, onSaved }: { r: Row; yearNo: number; waived: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [status, setStatus] = useState<string>(r.dues_status === "unpaid" ? "paid" : r.dues_status);
  const [amount, setAmount] = useState(r.dues_amount_cents != null ? String(r.dues_amount_cents / 100) : "");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setErr("");
    let cents: number | null = null;
    const raw = amount.trim().replace(/^\$/, "");
    if ((status === "paid" || status === "gear_contribution") && raw) {
      if (!/^\d{1,4}(\.\d{1,2})?$/.test(raw)) { setErr("Enter an amount like 20 or 20.00, or leave it empty."); return; }
      cents = Math.round(Number(raw) * 100);
    }
    setBusy(true);
    try { await rpc("set_club_dues", { p_membership: r.membership_id, p_status: status, p_amount_cents: cents, p_note: note.trim() || null }); await onSaved(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Modal title={`${r.full_name}: ${yearNo} fee`} onClose={onClose}>
      <p className="muted small">{waived ? `The ${yearNo} fee is waived for everyone. ` : ""}Recorded: {DUES[r.dues_status]}{r.dues_changed_by_name ? ` · last changed by ${r.dues_changed_by_name}` : ""}</p>
      <div className="form">
        <div className="choice-row" role="radiogroup" aria-label="Fee">
          {Object.entries(DUES).map(([k, v]) => <button key={k} type="button" className="choice" role="radio" aria-checked={status === k} aria-pressed={status === k} onClick={() => setStatus(k)}>{v}</button>)}
        </div>
        {(status === "paid" || status === "gear_contribution") && <label><span>Amount (optional)</span><input inputMode="decimal" placeholder="20" value={amount} onChange={e => setAmount(e.target.value)} /></label>}
        <label><span>Note (optional, kept in the history)</span><input maxLength={300} value={note} onChange={e => setNote(e.target.value)} /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={() => void save()}>Save</button></div>
      </div>
    </Modal>
  );
}

export function DuesHistory() {
  const club = useClub();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const yearNo = club.overview?.current_year;
  useEffect(() => {
    if (!club.team || !club.exec) return;
    rpc("club_dues_history", { p_team: club.team.id, p_year: yearNo, p_membership: null }).then(setRows, e => setErr((e as Error).message));
  }, [club.team, club.exec, yearNo]);
  const block = execBlock(club);
  return (
    <Page title="Membership fee history" intro="Every change to a member's yearly fee, newest first. History cannot be edited or removed.">
      {block || (err ? <p className="error">{err}</p> : !rows ? <p className="muted">Loading…</p> : !rows.length ? <p className="empty">No fee changes recorded for {yearNo}.</p> : (
        <ul className="hist">{rows.map((x, i) => (
          <li key={i}>{x.changed_by_name} ({x.changed_by_office}) changed {x.member_name}'s {x.membership_year} fee from {x.previous_status ? DUES[x.previous_status] : "no record"} to {DUES[x.new_status]}
            {x.new_amount_cents != null ? ` (${money(x.new_amount_cents)})` : ""} on {dateText(x.changed_at)}.{x.note && <small className="muted"> “{x.note}”</small>}</li>))}
        </ul>))}
    </Page>
  );
}
