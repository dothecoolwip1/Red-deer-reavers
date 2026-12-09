import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "../../data/supabase";
import { reaversTeam, rpc, words, type Row } from "../../data/club";
import { useStore, useToast } from "../../ui";

// The signed-in person's club record, the meetings they can see and the notices, shared by every Club page, Home and the vote-now bar.

export type Club = {
  /** Demo mode: the club's meetings and votes live only in BuhurtOS, so there is nothing to show. */
  demo: boolean;
  loading: boolean;
  error: string;
  team: { id: string; name: string } | null;
  /** club_membership_overview: memberships, years, offices, can_view_roster, can_change_dues … */
  overview: Row | null;
  /** This year's membership, or null when the person hasn't joined. */
  mine: Row | null;
  /** This membership year (fee, applications open …). */
  year: Row | null;
  /** The database says this person is a current office holder (sees the executive's meeting tools, members and dues, notices). */
  exec: boolean;
  /** club_meetings_list: { meetings, can_manage, can_view_admin } */
  meetings: Row | null;
  meetingsError: string;
  notices: Row | null;
  reload: () => Promise<void>;
  reloadMeetings: () => Promise<void>;
  reloadNotices: () => Promise<void>;
};

const ClubContext = createContext<Club | null>(null);
export function useClub(): Club {
  const c = useContext(ClubContext);
  if (!c) throw new Error("Club missing");
  return c;
}

export function ClubProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const toast = useToast();
  const demo = store.session.mode === "demo";
  const [team, setTeam] = useState<Club["team"]>(null);
  const [overview, setOverview] = useState<Row | null>(null);
  const [meetings, setMeetings] = useState<Row | null>(null);
  const [meetingsError, setMeetingsError] = useState("");
  const [notices, setNotices] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!demo);
  const teamRef = useRef<string | null>(null);

  const reloadMeetings = useCallback(async () => {
    const t = teamRef.current;
    if (!t) return;
    try { setMeetings(await rpc("club_meetings_list", { p_team: t })); setMeetingsError(""); }
    catch (e) { setMeetingsError((e as Error).message); }
  }, []);
  const reloadNotices = useCallback(async () => {
    const t = teamRef.current;
    if (!t) return;
    try { setNotices(await rpc("club_notices", { p_team: t, p_limit: 100 })); }
    catch (e) { setNotices({ notices: [], can_post: false, error: (e as Error).message }); }
  }, []);
  const reload = useCallback(async () => {
    if (demo) return;
    try {
      const t = await reaversTeam();
      teamRef.current = t.id;
      setTeam(t);
      const o = await rpc("club_membership_overview", { p_team: t.id }, "Could not load your membership.");
      setOverview(o);
      setError("");
      await Promise.all([reloadMeetings(), reloadNotices()]);
    } catch (e) { setError(words(e)); }
    finally { setLoading(false); }
  }, [demo, reloadMeetings, reloadNotices]);

  useEffect(() => { void reload(); }, [reload]);

  // The list is refreshed every 20 seconds while the app is open, so Home and the vote-now bar follow a vote the executive opens elsewhere.
  useEffect(() => {
    if (demo) return;
    const timer = setInterval(() => { if (!document.hidden) void reloadMeetings(); }, 20000);
    const onShow = () => { if (!document.hidden) void reloadMeetings(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onShow); };
  }, [demo, reloadMeetings]);

  // A pending member is told the moment the executive approves them.
  useEffect(() => {
    if (demo) return;
    const uid = store.session.userId;
    const channel = supabase().channel("reavers-membership-" + uid)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "club_memberships", filter: "user_id=eq." + uid }, payload => {
        const before = (payload.old as Row)?.status, after = (payload.new as Row)?.status;
        if (before === "pending" && after === "active") {
          const body = "Your membership has been approved. Welcome to the Red Deer Reavers!";
          toast(body);
          try { if ("Notification" in window && Notification.permission === "granted") new Notification("Red Deer Reavers Membership Approved", { body }); } catch { /* ignore */ }
        }
        void reload();
      })
      .subscribe();
    return () => { void supabase().removeChannel(channel); };
  }, [demo, store.session.userId, reload, toast]);

  const value = useMemo<Club>(() => {
    const o = overview;
    const mine = o ? (o.memberships || []).find((x: Row) => x.year === o.current_year) || null : null;
    const year = o ? (o.years || []).find((y: Row) => y.year === o.current_year) || null : null;
    return { demo, loading, error, team, overview: o, mine, year, exec: !!o?.can_view_roster, meetings, meetingsError, notices, reload, reloadMeetings, reloadNotices };
  }, [demo, loading, error, team, overview, meetings, meetingsError, notices, reload, reloadMeetings, reloadNotices]);
  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>;
}

/** Shown in place of a club page when it can't work: demo mode, still loading, or BuhurtOS unreachable. Returns null when all is well. */
export function ClubGate({ club }: { club: Club }) {
  if (club.demo) return <p className="empty">Club meetings, votes and memberships live in BuhurtOS, so they aren't part of the demo. Sign in to see them.</p>;
  if (club.loading) return <p className="muted" aria-busy="true">Loading…</p>;
  if (club.error) return <p className="error" role="alert">{club.error}</p>;
  if (club.overview && !club.overview.enabled) return <p className="empty">Membership is not set up yet.</p>;
  return null;
}
