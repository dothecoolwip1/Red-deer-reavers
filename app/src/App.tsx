import { useEffect, useMemo, useState } from "react";
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { demoStore } from "./data/demo";
import { SITE_URL } from "./data/config";
import { isMissingSetup, liveSession, liveStore, supabase } from "./data/supabase";
import type { Store } from "./data/types";
import { ROLE_LABEL, can, type Action } from "./lib/roles";
import { StoreProvider, ToastHost, errorText } from "./ui";
import { Dashboard } from "./pages/Dashboard";
import { Ledger } from "./pages/Ledger";
import { Claims } from "./pages/Claims";
import { Budgets } from "./pages/Budgets";
import { Pay } from "./pages/Pay";
import { Buy } from "./pages/Buy";
import { Events } from "./pages/Events";
import { Signups } from "./pages/Signups";
import { Sales } from "./pages/Sales";
import { Dues } from "./pages/Dues";
import { Tournaments } from "./pages/Tournaments";
import { Sponsors } from "./pages/Sponsors";
import { Grants } from "./pages/Grants";
import { Compliance } from "./pages/Compliance";
import { Gear } from "./pages/Gear";
import { Waivers } from "./pages/Waivers";
import { Incidents } from "./pages/Incidents";
import { SiteEditor } from "./pages/SiteEditor";
import { Calendar } from "./pages/website/Calendar";
import { TeamPage } from "./pages/website/TeamPage";
import { Practices } from "./pages/website/Practices";
import { Inquiries } from "./pages/website/Inquiries";
import { MerchStore } from "./pages/website/MerchStore";
import { Promo } from "./pages/website/Promo";
import { SiteSettings } from "./pages/website/SiteSettings";
import { Attendance } from "./pages/Attendance";
import { PageAccess } from "./pages/PageAccess";
import { FighterProfiles } from "./pages/FighterProfiles";
import { Reminders } from "./pages/Reminders";
import { Social } from "./pages/Social";
import type { PageId } from "./lib/pages";
import { myProfile } from "./data/club";
import { ClubProvider, useClub } from "./pages/club/ClubContext";
import { NewPassword, ProfileSetup, SignIn } from "./pages/club/Auth";
import { Meetings, OldLink } from "./pages/club/Meetings";
import { Meeting } from "./pages/club/Meeting";
import { Membership } from "./pages/club/Membership";
import { NoticesAdmin, NoticesPage, unreadNotices } from "./pages/club/Notices";
import { ExecMeeting, ExecMeetings } from "./pages/club/ExecMeetings";
import { ClubMembers, DuesHistory } from "./pages/club/Members";
import { VoteNowBar } from "./pages/club/ClubHome";

/**
 * need: a role action, a staff page whose access an admin can change per person (see lib/pages.ts), or "club-exec": the club's current
 * office holders, as the BuhurtOS database says (club_membership_overview.can_view_roster).
 */
type Nav = { path: string; label: string; need: Action | { page: PageId } | "club-exec"; element: JSX.Element; group: string; hidden?: boolean };
const NAV: Nav[] = [
  { path: "/", label: "Home", need: "club", element: <Dashboard />, group: "" },
  { path: "/meetings", label: "Meetings and votes", need: "club", element: <Meetings />, group: "Club" },
  { path: "/meetings/:id", label: "Meeting", need: "club", element: <Meeting />, group: "Club", hidden: true },
  { path: "/notices", label: "Notices", need: "club", element: <NoticesPage />, group: "Club" },
  { path: "/membership", label: "My membership", need: "club", element: <Membership />, group: "Club" },
  { path: "/members-link", label: "Old link", need: "club", element: <OldLink />, group: "Club", hidden: true },
  { path: "/club/meetings", label: "Run meetings", need: "club-exec", element: <ExecMeetings />, group: "Club admin" },
  { path: "/club/meetings/:id", label: "Run a meeting", need: "club-exec", element: <ExecMeeting />, group: "Club admin", hidden: true },
  { path: "/club/members", label: "Membership", need: "club-exec", element: <ClubMembers />, group: "Club admin" },
  { path: "/club/notices", label: "Post notices", need: "club-exec", element: <NoticesAdmin />, group: "Club admin" },
  { path: "/club/dues-history", label: "Fee history", need: "club-exec", element: <DuesHistory />, group: "Club admin" },
  { path: "/attendance", label: "Attendance", need: { page: "attendance" }, element: <Attendance />, group: "Team" },
  { path: "/fighters", label: "Fighter profiles", need: "self.basic", element: <FighterProfiles />, group: "Team" },
  { path: "/reminders", label: "Reminders", need: "records.view", element: <Reminders />, group: "Team" },
  { path: "/access", label: "Page access", need: "access.manage", element: <PageAccess />, group: "Team" },
  { path: "/ledger", label: "Ledger", need: { page: "ledger" }, element: <Ledger />, group: "Money" },
  { path: "/claims", label: "Reimbursements", need: "self.use", element: <Claims />, group: "Money" },
  { path: "/budget", label: "Budget", need: { page: "budget" }, element: <Budgets />, group: "Money" },
  { path: "/pay", label: "Pay the club", need: "self.basic", element: <Pay />, group: "Money" },
  { path: "/sales", label: "Square sales", need: { page: "sales" }, element: <Sales />, group: "Money" },
  { path: "/dues", label: "Dues", need: { page: "dues" }, element: <Dues />, group: "Money" },
  { path: "/tournaments", label: "Tournaments", need: { page: "tournaments" }, element: <Tournaments />, group: "Money" },
  { path: "/sponsors", label: "Sponsors", need: { page: "sponsors" }, element: <Sponsors />, group: "Growth" },
  { path: "/grants", label: "Grants", need: { page: "grants" }, element: <Grants />, group: "Growth" },
  { path: "/social", label: "Social media", need: { page: "social" }, element: <Social />, group: "Growth" },
  { path: "/waivers", label: "Waiver", need: "self.basic", element: <Waivers />, group: "Safety" },
  { path: "/incidents", label: "Incidents", need: "self.basic", element: <Incidents />, group: "Safety" },
  { path: "/gear", label: "Armory", need: { page: "gear" }, element: <Gear />, group: "Safety" },
  { path: "/compliance", label: "Deadlines", need: { page: "compliance" }, element: <Compliance />, group: "Society" },
  { path: "/calendar", label: "Calendar", need: { page: "calendar" }, element: <Calendar />, group: "Website" },
  { path: "/signups", label: "Event sign-ups", need: { page: "calendar" }, element: <Signups />, group: "Website" },
  { path: "/team", label: "Team page", need: { page: "team" }, element: <TeamPage />, group: "Website" },
  { path: "/practices", label: "Practices", need: { page: "practices" }, element: <Practices />, group: "Website" },
  { path: "/inquiries", label: "Inquiries", need: { page: "inquiries" }, element: <Inquiries />, group: "Website" },
  { path: "/site", label: "Site editor", need: { page: "site" }, element: <SiteEditor />, group: "Website" },
  { path: "/store", label: "Merch store", need: "money.edit", element: <MerchStore />, group: "Website" },
  { path: "/qr", label: "QR codes", need: { page: "qr" }, element: <Promo />, group: "Website" },
  { path: "/site-settings", label: "Site settings", need: { page: "site-settings" }, element: <SiteSettings />, group: "Website" }
];

type Gate =
  | { kind: "loading" }
  | { kind: "signed-out"; note?: string }
  | { kind: "recovery" }
  | { kind: "profile"; suggested: string }
  | { kind: "ready"; store: Store; note?: string };

/** The open pages anyone can use without signing in: the pay page and the event sign-up pages. */
const openPage = (): "buy" | "events" | null =>
  /^#\/buy(\?|$)/.test(window.location.hash) ? "buy" : /^#\/events(\/|\?|$)/.test(window.location.hash) ? "events" : null;

export function App() {
  const [open, setOpen] = useState(openPage);
  useEffect(() => {
    const onHash = () => setOpen(openPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // The open pages need no sign-in, so they skip the gate entirely.
  return open === "buy" ? <ToastHost><Buy /></ToastHost> : open === "events" ? <ToastHost><Events /></ToastHost> : <SignedInApp />;
}

/** A password-reset link lands with ?reset=1 (or the code was typed in): the next screen is "choose a new password". */
function inRecovery() {
  try { if (sessionStorage.getItem("rdr-recovery") === "1") return true; } catch { /* ignore */ }
  return new URLSearchParams(window.location.search).get("reset") === "1";
}
function leaveRecovery() {
  try { sessionStorage.removeItem("rdr-recovery"); } catch { /* ignore */ }
  if (window.location.search) window.history.replaceState(null, "", window.location.pathname + window.location.hash);
}
/** An email link opened in another browser can't finish signing in (PKCE), but the email is confirmed by then: say so. */
function linkProblem(): string | undefined {
  const q = new URLSearchParams(window.location.search), hq = new URLSearchParams(window.location.hash.replace(/^#\/?/, ""));
  const err = q.get("error_description") || hq.get("error_description");
  if (!err) return undefined;
  return /expired|invalid/i.test(err) ? "That email link has expired or was already used. Ask for a new one." : "That email link could not be used: " + err;
}

function SignedInApp() {
  const [gate, setGate] = useState<Gate>({ kind: "loading" });

  async function check() {
    try {
      const session = await liveSession();
      if (!session) return setGate({ kind: "signed-out", note: linkProblem() });
      if (inRecovery()) return setGate({ kind: "recovery" });
      // BuhurtOS's first-sign-in step, once per account (people who signed up here, or with Google, the first time).
      const profile = await myProfile(session.userId).catch(() => ({ onboarded_at: "unknown", display_name: null }));
      if (!profile || !profile.onboarded_at) return setGate({ kind: "profile", suggested: profile?.display_name || (session.name === session.email ? "" : session.name) });
      setGate({ kind: "ready", store: liveStore(session) });
    } catch (e) {
      if (isMissingSetup(e)) setGate({ kind: "ready", store: demoStore(), note: "The app's database tables aren't set up yet, so you're looking at sample data. Nothing you do here is saved to the club's records." });
      else setGate({ kind: "signed-out", note: errorText(e) });
    }
  }

  useEffect(() => {
    void check();
    const { data } = supabase().auth.onAuthStateChange(event => {
      if (event === "PASSWORD_RECOVERY") { try { sessionStorage.setItem("rdr-recovery", "1"); } catch { /* ignore */ } }
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "PASSWORD_RECOVERY") void check();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <ToastHost>
      {gate.kind === "loading" && <div className="center"><p className="muted">Opening the hall…</p></div>}
      {gate.kind === "signed-out" && <SignIn note={gate.note} onDemo={() => setGate({ kind: "ready", store: demoStore(), note: "Demo mode: sample data stored only in this browser." })} />}
      {gate.kind === "recovery" && <NewPassword onDone={() => { leaveRecovery(); void check(); }} />}
      {gate.kind === "profile" && <ProfileSetup suggested={gate.suggested} onDone={() => void check()} />}
      {gate.kind === "ready" && <Shell store={gate.store} note={gate.note} onExit={async () => { await gate.store.signOut(); setGate({ kind: "signed-out" }); }} />}
    </ToastHost>
  );
}

function Shell({ store, note, onExit }: { store: Store; note?: string; onExit: () => void }) {
  return (
    <StoreProvider value={store}>
      <ClubProvider>
        <HashRouter>
          <ShellInner store={store} note={note} onExit={onExit} />
        </HashRouter>
      </ClubProvider>
    </StoreProvider>
  );
}

function ShellInner({ store, note, onExit }: { store: Store; note?: string; onExit: () => void }) {
  const club = useClub();
  // Club admin pages are always routed (they check for themselves, so a link opened before the club record loads still lands there);
  // the menu shows them only to current office holders.
  const allowed = useMemo(() => NAV.filter(n => n.need === "club-exec" || (typeof n.need === "string" ? can(store.session.role, n.need) : store.session.pages[n.need.page] > 0)), [store]);
  const nav = allowed.filter(n => !n.hidden && (n.need !== "club-exec" || club.exec));
  const [menu, setMenu] = useState(false);
  const groups = [...new Set(nav.map(n => n.group))];
  const unread = unreadNotices(club.notices);
  return (
    <div className="shell">
      <header className="top">
        <button className="ghost menu-button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-controls="nav" aria-label="Menu">☰</button>
        <a className="brand" href={SITE_URL}><img src={`${import.meta.env.BASE_URL}crest.png`} alt="" width="28" height="28" /> Reavers</a>
        <span className="who">{store.session.name} · {store.session.role === "finance" ? "Admin" : store.session.role === "none" ? (club.mine ? "Club member" : "Signed in") : ROLE_LABEL[store.session.role]}{store.session.mode === "demo" && " · demo"}</span>
        <button className="ghost" onClick={onExit}>{store.session.mode === "demo" ? "Leave demo" : "Sign out"}</button>
      </header>
      <SideNav nav={nav} groups={groups} open={menu} onPick={() => setMenu(false)} badges={{ "/notices": unread }} />
      <main>
        {note && <p className="banner">{note}</p>}
        <Routes>
          {allowed.map(n => <Route key={n.path} path={n.path} element={n.element} />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <VoteNowBar />
    </div>
  );
}

/** The side menu. Each section's heading is a clear label, and the section holding the open page is marked. */
function SideNav({ nav, groups, open, onPick, badges }: { nav: Nav[]; groups: string[]; open: boolean; onPick: () => void; badges: Record<string, number> }) {
  const { pathname } = useLocation();
  const current = nav.find(n => n.path === pathname)?.group ?? (pathname.startsWith("/club/") ? "Club admin" : pathname.startsWith("/meetings") ? "Club" : "");
  return (
    <nav id="nav" className={open ? "side open" : "side"} onClick={onPick} aria-label="Sections">
      {groups.map(g => (
        <div key={g || "home"} className={g && g === current ? "nav-group current" : "nav-group"}>
          {g && <h3 aria-current={g === current ? "true" : undefined}>{g}</h3>}
          {nav.filter(n => n.group === g).map(n => <NavLink key={n.path} to={n.path} end={n.path === "/"}>{n.label}{badges[n.path] ? <span className="nav-badge" aria-label={`${badges[n.path]} new`}>{badges[n.path]}</span> : null}</NavLink>)}
        </div>))}
    </nav>
  );
}
