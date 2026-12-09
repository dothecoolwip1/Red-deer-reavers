import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { rpc, timeText, type Row } from "../../data/club";
import { Page, Pill, useAction } from "../../ui";
import { ClubGate, useClub } from "./ClubContext";
import { execBlock } from "./ExecMeetings";

// Notices: the executive writes, members read them on Home (pinned first).

const SEEN_KEY = "rdr-notices-seen";
const seenAt = () => { try { return localStorage.getItem(SEEN_KEY) || ""; } catch { return ""; } };
const markSeen = () => { try { localStorage.setItem(SEEN_KEY, new Date().toISOString()); } catch { /* ignore */ } };
export const unreadNotices = (notices: Row | null) => { const seen = seenAt(); return (notices?.notices || []).filter((n: Row) => n.posted_at > seen).length; };

function NoticeRow({ n, seen, full }: { n: Row; seen: string; full: boolean }) {
  const [open, setOpen] = useState(full || n.body.length <= 220);
  return (
    <article className={`notice${n.pinned ? " pinned" : ""}`}>
      <div className="notice-head"><b>{n.title}</b>{n.posted_at > seen && <Pill tone="live">New</Pill>}{n.pinned && <Pill tone="later">Pinned</Pill>}</div>
      <div className="muted small">{n.posted_by_name} · {timeText(n.posted_at)}{n.updated_at > n.posted_at ? " · edited" : ""}</div>
      <div className="pre">{open ? n.body : n.body.slice(0, 200).replace(/\s+\S*$/, "") + "…"}</div>
      {!open && <button type="button" className="small-btn" onClick={() => setOpen(true)}>Read more</button>}
    </article>
  );
}

/** The notices card on Home (limit) and the full list on the Notices page (no limit). */
export function NoticesCard({ limit }: { limit?: number }) {
  const club = useClub();
  const [seen] = useState(seenAt);
  useEffect(() => { if (club.notices) { const t = setTimeout(markSeen, 1500); return () => clearTimeout(t); } }, [club.notices]);
  const list: Row[] = club.notices?.notices || [];
  return (
    <article className="card club-card">
      <h2>Notices</h2>
      {!club.notices ? <p className="muted">Loading…</p>
        : club.notices.error ? <p className="error small">{club.notices.error}</p>
        : !list.length ? <p className="muted small">Nothing posted yet.{club.notices.can_post ? " Post the first one from Club admin › Notices." : ""}</p>
        : <>
          {list.slice(0, limit || list.length).map(n => <NoticeRow key={n.id} n={n} seen={seen} full={!limit} />)}
          {limit && list.length > limit && <Link to="/notices">All {list.length} notices</Link>}
        </>}
    </article>
  );
}

export function NoticesPage() {
  const club = useClub();
  const gate = ClubGate({ club });
  return <Page title="Notices" intro="News from the club executive, pinned notices first.">{gate || (club.mine || club.exec ? <NoticesCard /> : <p className="empty">Notices are for Red Deer Reavers members. <Link to="/membership">Join</Link> to see them.</p>)}</Page>;
}

export function NoticesAdmin() {
  const club = useClub();
  const run = useAction();
  const [archived, setArchived] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Row | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [formErr, setFormErr] = useState("");
  const load = async () => {
    if (!club.team) return;
    try { setRows((await rpc("club_notices", { p_team: club.team.id, p_limit: 200, p_archived: archived }))?.notices || []); setErr(""); }
    catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { void load(); }, [club.team, archived]); // eslint-disable-line react-hooks/exhaustive-deps
  const startEdit = (n: Row | null) => { setEdit(n); setTitle(n?.title || ""); setBody(n?.body || ""); setPinned(!!n?.pinned); setFormErr(""); window.scrollTo(0, 0); };
  const after = async () => { await load(); await club.reloadNotices(); };
  async function save() {
    setFormErr("");
    if (title.trim().length < 3) { setFormErr("Give the notice a short title."); return; }
    if (!body.trim()) { setFormErr("Write the notice."); return; }
    const ok = await run(() => edit
      ? rpc("update_club_notice", { p_notice: edit.id, p_title: title.trim(), p_body: body.trim(), p_pinned: pinned })
      : rpc("post_club_notice", { p_team: club.team?.id, p_title: title.trim(), p_body: body.trim(), p_pinned: pinned }),
    edit ? "Notice updated." : "Notice posted: every member sees it on Home.");
    if (ok) { startEdit(null); await after(); }
  }
  const act = async (fn: string, args: Row, done: string, ask?: string) => { if (ask && !window.confirm(ask)) return; if (await run(() => rpc(fn, args), done)) await after(); };
  const block = execBlock(club);
  return (
    <Page title="Post notices" intro="Members see notices on Home, pinned ones first. Keep it short; link out for the long version.">
      {block || <>
        <section className="card club-card form">
          <h2>{edit ? "Edit notice" : "Post a notice"}</h2>
          <label><span>Title</span><input maxLength={120} placeholder="e.g. Practice moved to 4 pm this Sunday" value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label><span>Notice</span><textarea rows={5} maxLength={4000} placeholder="What members need to know" value={body} onChange={e => setBody(e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} /><span>Pin to the top</span></label>
          {formErr && <p className="error" role="alert">{formErr}</p>}
          <div className="row-btns"><button type="button" className="primary" onClick={() => void save()}>{edit ? "Save changes" : "Post notice"}</button>{edit && <button type="button" onClick={() => startEdit(null)}>Cancel</button>}</div>
        </section>
        <section className="card club-card">
          <div className="card-head"><h2>{archived ? "Archived notices" : "Live notices"}</h2><button type="button" className="small-btn" onClick={() => setArchived(!archived)}>{archived ? "Show live" : "Show archive"}</button></div>
          {err ? <p className="error">{err}</p> : !rows ? <p className="muted">Loading…</p> : !rows.length ? <p className="muted small">{archived ? "Nothing archived." : "Nothing posted yet."}</p>
            : rows.map(n => (
              <div key={n.id} className="arow">
                <div><b>{n.title}</b> <small className="muted">{n.posted_by_name} · {timeText(n.posted_at)}</small> {n.pinned && <Pill tone="later">Pinned</Pill>}</div>
                <div className="row-btns">
                  {archived ? <button type="button" className="small-btn" onClick={() => void act("archive_club_notice", { p_notice: n.id, p_archived: false }, "Notice restored.")}>Restore</button> : <>
                    <button type="button" className="small-btn" onClick={() => startEdit(n)}>Edit</button>
                    <button type="button" className="small-btn" onClick={() => void act("update_club_notice", { p_notice: n.id, p_title: n.title, p_body: n.body, p_pinned: !n.pinned }, n.pinned ? "Unpinned." : "Pinned to the top.")}>{n.pinned ? "Unpin" : "Pin"}</button>
                    <button type="button" className="small-btn" onClick={() => void act("archive_club_notice", { p_notice: n.id, p_archived: true }, "Notice archived.", `Archive "${n.title}"? Members stop seeing it; you can restore it later.`)}>Archive</button>
                  </>}
                </div>
              </div>))}
        </section>
      </>}
    </Page>
  );
}
