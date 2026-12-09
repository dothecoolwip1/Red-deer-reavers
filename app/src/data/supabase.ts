import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { RECEIPTS_BUCKET, SITE_MEDIA_BUCKET, SUPABASE_KEY, SUPABASE_URL, TABLE_PREFIX } from "./config";
import type { CheckoutRequest, Id, PublicSignup, RegistrationCheck, Session, SignupForm, SquareItem, Store, TableName, Tables } from "./types";
import { isRole, type Role } from "../lib/roles";
import { liveWebsite } from "./website";
import { liveAttendance } from "./attendance";
import { liveAccess } from "./access";
import { liveFighterProfiles } from "./fighterProfiles";
import { liveReminders } from "./reminders";
import { liveSocial } from "./social";
import { parseLevels } from "../lib/pages";

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
  });
  return client;
}

const table = (name: TableName) => supabase().from(TABLE_PREFIX + name);
const ORDER: Partial<Record<TableName, [string, boolean]>> = {
  transactions: ["date", false], reimbursements: ["created_at", false], compliance: ["due", true], grants: ["deadline", true],
  sponsors: ["name", true], gear: ["name", true], incidents: ["date", false], waivers: ["signed_at", false],
  budgets: ["category", true], payment_links: ["title", true], gear_log: ["at", false], sponsor_deliverables: ["due", true],
  site_content: ["updated_at", false], site_content_history: ["changed_at", false],
  square_items: ["sort_order", true], square_payments: ["paid_at", false], dues: ["month", false], dues_exemptions: ["starts_month", false],
  qr_codes: ["created_at", false],
  event_signups: ["event_date", true], event_tickets: ["sort_order", true], event_registrations: ["created_at", false]
};

/** Starts a Square checkout through the reavers-square-checkout function. Works signed in or not (the open pay page). */
export async function startCheckout(req: CheckoutRequest): Promise<string> {
  const { data, error } = await supabase().functions.invoke("reavers-square-checkout", { body: req });
  if (error) {
    // The function answers problems in words for the buyer ({ error }); show those rather than the HTTP status.
    const ctx = (error as { context?: Response }).context;
    const said = ctx && typeof ctx.json === "function" ? await ctx.json().then(b => b?.error as string | undefined, () => undefined) : undefined;
    throw new Error(said || "Couldn't reach Square. Try again in a minute, or pay at the table.");
  }
  if (!data?.url) throw new Error(data?.error || "Square didn't start the checkout.");
  return data.url as string;
}

/** What the club sells on the open pay page, for people who aren't signed in. */
export async function publicItems(): Promise<SquareItem[]> {
  const { data, error } = await supabase().from(TABLE_PREFIX + "square_items").select("*").eq("active", true).eq("public", true).order("sort_order");
  fail(error);
  return (data || []) as SquareItem[];
}

/** Events taking sign-ups (or one event's, open or closed), with tickets and spots left. No sign-in needed. */
export async function publicSignups(eventId?: string): Promise<PublicSignup[]> {
  const { data, error } = await supabase().rpc("reavers_app_event_public", eventId ? { p_event_id: eventId } : {});
  fail(error);
  return (data || []) as PublicSignup[];
}

/** Signs someone up through the reavers-event-signup function: Square's payment page for a paid ticket, or straight back. */
export async function startSignup(req: SignupForm): Promise<{ url: string; status: "free" | "pending"; registration: string }> {
  const { data, error } = await supabase().functions.invoke("reavers-event-signup", { body: req });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const said = ctx && typeof ctx.json === "function" ? await ctx.json().then(b => b?.error as string | undefined, () => undefined) : undefined;
    throw new Error(said || "Couldn't save your sign-up. Try again in a minute.");
  }
  if (!data?.url) throw new Error(data?.error || "Couldn't save your sign-up.");
  return data;
}

/** How a registration stands after Square sends the buyer back (paid, or still waiting on Square). */
export async function registrationStatus(id: string): Promise<RegistrationCheck | null> {
  const { data, error } = await supabase().rpc("reavers_app_event_registration_status", { p_id: id });
  fail(error);
  return (data || null) as RegistrationCheck | null;
}

function fail(error: { message: string; code?: string } | null): void {
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
}

/** True when the reavers_app_* migration has not been applied to the database yet. */
export const isMissingSetup = (e: unknown) => {
  const code = (e as { code?: string })?.code;
  return code === "PGRST202" || code === "PGRST205" || code === "42883" || code === "42P01";
};

export async function liveSession(): Promise<Session | null> {
  const { data } = await supabase().auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const { data: role, error } = await supabase().rpc("reavers_app_my_role");
  fail(error);
  const meta = user.user_metadata || {};
  const r: Role = isRole(role) ? role : "none";
  // Before the page access migration is applied the function doesn't exist: every page then follows the role, as before.
  const pages = await supabase().rpc("reavers_app_my_pages");
  if (pages.error && !isMissingSetup(pages.error)) fail(pages.error);
  // Before the team roles migration is applied, treasury manages access, as before.
  const manage = await supabase().rpc("reavers_app_can_manage_access");
  if (manage.error && !isMissingSetup(manage.error)) fail(manage.error);
  return {
    mode: "live",
    userId: user.id,
    email: user.email || "",
    name: meta.full_name || meta.name || meta.user_name || user.email || "Member",
    role: r,
    pages: parseLevels(r, pages.error ? null : pages.data),
    manageRoles: manage.error ? r === "finance" : manage.data === true
  };
}

export function liveStore(session: Session): Store {
  return {
    session,
    async list<T extends TableName>(name: T) {
      const order = ORDER[name];
      let query = table(name).select("*");
      if (order) query = query.order(order[0], { ascending: order[1], nullsFirst: false });
      const { data, error } = await query.limit(5000);
      fail(error);
      return (data || []) as Tables[T][];
    },
    async insert<T extends TableName>(name: T, row: Partial<Tables[T]>) {
      const { data, error } = await table(name).insert(row as never).select().single();
      fail(error);
      return data as Tables[T];
    },
    async insertMany(name, rows) {
      if (!rows.length) return 0;
      const { error } = await table(name).insert(rows as never);
      fail(error);
      return rows.length;
    },
    async update(name, id, patch) {
      const { error } = await table(name).update(patch as never).eq("id", id);
      fail(error);
    },
    async remove(name, id) {
      const { error } = await table(name).delete().eq("id", id);
      fail(error);
    },
    async approveClaim(id: Id) {
      const { data, error } = await supabase().rpc("reavers_app_approve_reimbursement", { p_id: id });
      fail(error);
      return String(data);
    },
    async payClaim(id, paidOn) {
      const { error } = await supabase().rpc("reavers_app_pay_reimbursement", { p_id: id, p_paid_on: paidOn });
      fail(error);
    },
    async rejectClaim(id, note) {
      const { error } = await supabase().rpc("reavers_app_reject_reimbursement", { p_id: id, p_note: note });
      fail(error);
    },
    async uploadReceipt(file) {
      const safe = file.name.replace(/[^\w.-]+/g, "-").slice(-80);
      const path = `${session.userId}/${Date.now()}-${safe}`;
      const { error } = await supabase().storage.from(RECEIPTS_BUCKET).upload(path, file, { contentType: file.type });
      fail(error);
      return path;
    },
    async receiptUrl(path) {
      const { data, error } = await supabase().storage.from(RECEIPTS_BUCKET).createSignedUrl(path, 300);
      return error ? null : data.signedUrl;
    },
    async uploadSiteImage(file) {
      const safe = file.name.replace(/[^\w.-]+/g, "-").slice(-80);
      const path = `${new Date().getFullYear()}/${Date.now()}-${safe}`;
      const { error } = await supabase().storage.from(SITE_MEDIA_BUCKET).upload(path, file, { contentType: file.type });
      fail(error);
      return supabase().storage.from(SITE_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
    },
    async uploadSponsorLogo(file) {
      const safe = file.name.replace(/[^\w.-]+/g, "-").slice(-80);
      const path = `sponsors/${Date.now()}-${safe}`;
      const { error } = await supabase().storage.from(SITE_MEDIA_BUCKET).upload(path, file, { contentType: file.type });
      fail(error);
      return supabase().storage.from(SITE_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
    },
    website: liveWebsite(supabase),
    attendance: liveAttendance(supabase),
    access: liveAccess(supabase),
    fighterProfiles: liveFighterProfiles(supabase),
    reminders: liveReminders(supabase),
    social: liveSocial(supabase, () => session.userId),
    checkout: startCheckout,
    async setPaymentKind(id, kind) {
      const { error } = await supabase().rpc("reavers_app_square_set_kind", { p_payment: id, p_kind: kind });
      fail(error);
    },
    async signOut() {
      await supabase().auth.signOut();
    }
  };
}
