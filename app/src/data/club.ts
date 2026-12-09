import { supabase } from "./supabase";
import { TEAM_SLUG } from "./website";

// Club membership, meetings, voting and notices: the members area that used to live on the website (members.html), now in the app.
// Everything is decided by the BuhurtOS database (club_* and club_meeting_* functions; BuhurtOS docs/runbooks/CLUB_MEMBERSHIP.md):
// a member acts only on their own membership, RSVP, proxy and ballots; only current office holders run meetings, dues and notices.
// Ballots are secret: nobody can read how anyone voted. Nothing in the app is a security boundary.

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;

export type ClubMembershipStatus = "pending" | "active" | "inactive" | "removed";
export type DuesStatus = "unpaid" | "paid" | "waived" | "gear_contribution";
export type Rsvp = "in_person" | "video" | "proxy" | "not_attending";
export type Attendance = "present_in_person" | "present_video" | "absent";
export type MeetingKind = "agm" | "general" | "leadership" | "vote" | "special";

export const MEMBERSHIP: Record<string, string> = { pending: "Pending", active: "Active", inactive: "Inactive", removed: "Removed" };
export const DUES: Record<string, string> = { unpaid: "Unpaid", paid: "Paid", waived: "Waived", gear_contribution: "Gear contribution" };
export const RSVP: Record<Rsvp, string> = { in_person: "In Person", video: "Video Call", proxy: "Voting by Proxy", not_attending: "Not Attending" };
export const RSVP_DONE: Record<Rsvp, string> = { in_person: "Attending In Person", video: "Attending by Video Call", proxy: "Voting by Proxy", not_attending: "Not Attending" };
export const ATTEND: Record<Attendance, string> = { present_in_person: "Present in person", present_video: "Present by video", absent: "Absent" };
export const KINDS: Record<string, string> = { agm: "Annual General Meeting", general: "General meeting", leadership: "Leadership meeting", vote: "Vote", special: "Leadership meeting" };
export const KIND_SHORT: Record<string, string> = { agm: "AGM", general: "Meeting", leadership: "Leadership", vote: "Vote", special: "Leadership" };
export const OFFICE: Record<string, string> = { president: "President", secretary: "Secretary", treasurer: "Treasurer" };
export const TOPIC: Record<string, string> = { submitted: "Submitted", on_agenda: "Added to Agenda", addressed: "Addressed", withdrawn: "Withdrawn" };
export const NOM: Record<string, string> = { awaiting_acceptance: "Awaiting acceptance", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn" };
export const INTERESTS: [string, string][] = [["fighter", "Fighter"], ["volunteer", "Volunteer / helper"], ["fan", "Supporter / fan"], ["captain", "Team captain"], ["organizer", "Event organizer"]];
export const TZ = "America/Edmonton";
export const MIN_PASSWORD = 8;
// Keep in step with assets/js/buhurtos-config.js on the website.
export const BYLAWS_URL = "https://drive.google.com/file/d/1R9EDu7BpUZ1KM790BDNN0iIaXZYtUtCE/view?usp=drivesdk";
export const DISCORD_INVITE = "https://discord.gg/qzcBpnj8z4";
export const BOS_URL = "https://buhurt-os.app";

/** An error from the database or Supabase Auth, as words a person can act on. Never says whether an email address has an account. */
export function words(err: unknown, fallback?: string): string {
  const e = (err || {}) as { code?: string; message?: string; status?: number };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "You are offline. Try again when you have signal.";
  if (e.code === "42501") return "You do not have permission to do that.";
  if (["22023", "P0001", "P0002", "23505"].includes(e.code || "") && e.message) return e.message.charAt(0).toUpperCase() + e.message.slice(1).replace(/\.?$/, ".");
  const m = String(e.message || "").toLowerCase();
  if (e.code === "invalid_credentials" || m.includes("invalid login")) return "That email and password do not match. Check them, or use \"Forgot password\", Google or an email code.";
  if (e.code === "otp_expired" || (m.includes("token") && m.includes("expired")) || (m.includes("invalid") && (m.includes("otp") || m.includes("token")))) return "That code or link is not right or has expired. Ask for a new one.";
  if (e.code === "email_not_confirmed") return "Confirm your email address first: open the link in the email we sent when you created the account (you can send it again from \"Create account\").";
  if (e.code === "weak_password") return `Choose a stronger password: at least ${MIN_PASSWORD} characters, not a common one.`;
  if (e.code === "same_password") return "Your new password must be different from the old one.";
  if (e.code === "user_already_exists" || e.code === "email_exists") return "Could not create an account with that email. If you already have a BuhurtOS account, sign in or reset your password.";
  if (e.code === "signup_disabled" || e.code === "email_provider_disabled") return "New accounts cannot be created with email right now. Try \"Continue with Google\".";
  if (e.code === "email_address_not_authorized") return "Account emails cannot be sent to that address right now. Please contact the club executive.";
  if (e.code === "email_address_invalid" || e.code === "validation_failed") return "Enter a valid email address.";
  if (e.status === 429 || m.includes("rate limit")) return "Too many attempts. Wait a minute and try again.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Could not reach BuhurtOS. Check your signal and try again.";
  return fallback || (e.message ? e.message : "Something went wrong. Please try again.");
}

/** True when the database doesn't have this club_* function yet (an older BuhurtOS). */
export const missingFn = (err: unknown) => {
  const e = (err || {}) as { code?: string; message?: string };
  return e.code === "PGRST202" || e.code === "42883" || /could not find the function|does not exist/i.test(String(e.message || ""));
};

export class ClubError extends Error {
  code?: string;
  raw: unknown;
  constructor(raw: unknown, fallback?: string) {
    super(words(raw, fallback));
    this.code = (raw as { code?: string })?.code;
    this.raw = raw;
  }
}

/** Calls a BuhurtOS club function; failures throw a ClubError whose message is already in plain words. */
export async function rpc<T = any>(fn: string, args: Row = {}, fallback?: string): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw new ClubError(error, fallback);
  return data as T;
}

let teamCache: { id: string; name: string; slug: string } | null = null;
export async function reaversTeam() {
  if (teamCache) return teamCache;
  const { data, error } = await supabase().from("teams").select("id,name,slug").eq("slug", TEAM_SLUG).maybeSingle();
  if (error || !data) throw new ClubError(error, "Could not find the Red Deer Reavers in BuhurtOS.");
  teamCache = data as { id: string; name: string; slug: string };
  return teamCache;
}

export type Profile = { display_name: string | null; onboarded_at: string | null };
export async function myProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase().from("profiles").select("display_name,onboarded_at").eq("id", userId).maybeSingle();
  if (error) throw new ClubError(error);
  return (data || null) as Profile | null;
}

// ------------------------------------------------------------------ small helpers

export const money = (c: number | null | undefined) => (c == null ? "" : "$" + (c / 100).toFixed(c % 100 === 0 ? 0 : 2));
export const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });
export const timeText = (iso: string) => new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
export const kindLabel = (m: Row) => KINDS[m.kind] || "Meeting";
export const greeting = (d = new Date()) => (d.getHours() < 12 ? "Good morning" : d.getHours() < 18 ? "Good afternoon" : "Good evening");

/** A meeting still counts as upcoming until half an hour after it ends (6 hours after it starts when no end is set). */
export function isUpcoming(m: Row, now = Date.now()): boolean {
  const end = m.ends_at ? new Date(m.ends_at).getTime() : new Date(m.starts_at).getTime() + 6 * 3600e3;
  return !m.cancelled && end > now - 1800e3;
}
export const whenShort = (m: Row) => String(m.local_date || "").replace(/^[A-Za-z]+, /, "").replace(/, \d{4}$/, "") + " · " + (m.local_time || "");

/** DISPLAY ONLY: "(no currently active account)" reads "(account not currently linked)"; an office with no name says so. Grants nothing. */
const NOT_LINKED = " (account not currently linked)";
const OFFICER_NO_ACCOUNT: Record<string, string> = { treasurer: "Carmalee" };
export function officerName(office: string, name: string | null | undefined) {
  if (name) return String(name).replace(/\s*\(no currently active account\)\s*$/i, NOT_LINKED);
  return OFFICER_NO_ACCOUNT[office] ? OFFICER_NO_ACCOUNT[office] + NOT_LINKED : "not assigned";
}

function tzOffsetMin(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(date);
  const m: Record<string, string> = {};
  parts.forEach(p => { m[p.type] = p.value; });
  return (Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour, +m.minute, +m.second) - date.getTime()) / 60000;
}
/** 'YYYY-MM-DDTHH:MM' as a wall-clock time in Red Deer -> the instant, whatever time zone the phone is in. */
export function zonedToIso(wall: string, tz = TZ): string | null {
  const p = wall.split(/[-T:]/).map(Number);
  if (p.length < 5 || p.some(isNaN)) return null;
  const guess = Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4]);
  const off = tzOffsetMin(new Date(guess), tz);
  let utc = guess - off * 60000;
  const off2 = tzOffsetMin(new Date(utc), tz);
  if (off2 !== off) utc = guess - off2 * 60000;
  return new Date(utc).toISOString();
}
export function isoToWall(iso: string | null | undefined, tz = TZ): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso));
  const m: Record<string, string> = {};
  parts.forEach(p => { m[p.type] = p.value; });
  return `${m.year}-${m.month}-${m.day}T${m.hour}:${m.minute}`;
}

const icsText = (s: string) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, c => "\\" + c);
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** An .ics file and a Google Calendar link for one meeting. */
export function calendarLinks(mt: Row, page: string) {
  const start = new Date(mt.starts_at), end = mt.ends_at ? new Date(mt.ends_at) : new Date(start.getTime() + 2 * 3600e3);
  const about = "RSVP and vote in the Reavers app: " + page;
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Red Deer Reavers//Members//EN", "BEGIN:VEVENT", `UID:meeting-${mt.id}@red-deer-reavers`, "DTSTAMP:" + stamp(new Date()),
    "DTSTART:" + stamp(start), "DTEND:" + stamp(end), "SUMMARY:" + icsText(mt.title), mt.location ? "LOCATION:" + icsText(mt.location) : null, "DESCRIPTION:" + icsText(about), "END:VEVENT", "END:VCALENDAR"]
    .filter(Boolean).join("\r\n");
  const google = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(mt.title) + "&dates=" + stamp(start) + "/" + stamp(end)
    + (mt.location ? "&location=" + encodeURIComponent(mt.location) : "") + "&details=" + encodeURIComponent(about);
  return { ics: "data:text/calendar;charset=utf-8," + encodeURIComponent(ics), google };
}

/** The app's own address for a meeting (hash route), for sharing and calendars. */
export function appLink(path: string) {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#${path}`;
}

export function share(url: string, title: string, toast: (t: string) => void) {
  if (navigator.share) { navigator.share({ title, url }).catch(() => undefined); return; }
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast("Link copied."), () => toast(url));
  else toast(url);
}

/**
 * Old members-area links (reddeerreavers.com/members.html?view=…&meeting=…) forward to the app as #/members-link?view=…;
 * this says where each one lands now. `meetings` is the list, to find the current AGM or leadership meeting.
 */
export function oldLinkTarget(params: URLSearchParams, meetings: Row[] | null): string {
  const view = params.get("view") || "", id = params.get("meeting");
  const latest = (kind: string) => (meetings || []).filter(m => m.kind === kind).slice(-1)[0] as Row | undefined;
  switch (view) {
    case "meeting": return id ? `/meetings/${id}` : "/meetings";
    case "exec-meeting": return id ? `/club/meetings/${id}` : "/club/meetings";
    case "agm": { const a = latest("agm"); return a ? `/meetings/${a.id}` : "/meetings"; }
    case "leadership": { const l = latest("leadership"); return l ? `/meetings/${l.id}` : "/meetings"; }
    case "agm-admin": case "proxies": case "print": { const a = latest("agm"); return a ? `/club/meetings/${a.id}` : "/club/meetings"; }
    case "meetings": return "/meetings";
    case "exec-meetings": return "/club/meetings";
    case "members": case "exec-members": return "/club/members";
    case "history": case "exec-history": return "/club/dues-history";
    case "notices-admin": case "exec-notices": return "/club/notices";
    case "notices": return "/notices";
    case "account": case "me": case "mine": case "join": return "/membership";
    default: return "/";
  }
}

export function downloadCsvFile(name: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (x: unknown) => { const s = x == null ? "" : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = [header, ...rows].map(r => r.map(esc).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = "data:text/csv;charset=utf-8,\ufeff" + encodeURIComponent(text);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
