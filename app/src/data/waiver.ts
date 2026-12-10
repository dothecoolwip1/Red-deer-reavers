import type { SupabaseClient } from "@supabase/supabase-js";
import source from "../../supabase/waiver/waiver-2026-12.json";
import hacsaSource from "../../supabase/waiver/hacsa-liability-waiver.json";
import { edmontonToday, isMinor, receiptOf, type HacsaBody, type SignResult, type WaiverBody, type WaiverSignature, type WaiverVersion } from "../lib/waiver";

// The public waiver (migration 20261210000000_reavers_app_public_waiver.sql). Anyone reads the current text and signs it
// through two functions, signed in or not. The executive reads every signed copy; a signed-in person reads their own.

export interface WaiverApi {
  /** The current waiver text, or null when the migration hasn't been applied yet. */
  current(): Promise<WaiverVersion | null>;
  sign(p: Record<string, unknown>): Promise<SignResult>;
  /** Signed copies this person can read (all of them for the executive), newest first, without the signature images. */
  list(): Promise<WaiverSignature[]>;
  /** One signed copy with its signature image, and the exact waiver version it was signed on. */
  get(id: string): Promise<{ signature: WaiverSignature; version: WaiverVersion } | null>;
  voidIt(id: string, reason: string): Promise<void>;
  sample: boolean;
}

const LIST = "id,version_id,waiver_sha256,season,user_id,source,role,full_name,date_of_birth,is_minor,email,phone,city,guardian_name," +
  "guardian_relationship,guardian_email,guardian_phone,minor_ack_name,emergency_name,emergency_relationship,emergency_phone,health_answers," +
  "health_flagged,health_notes,initials,media_consent,signed_name,ip_address,user_agent,signed_at,voided_at,void_reason," +
  "address,postal_code,hacsa_version_id,hacsa_sha256,hacsa_membership";

function check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.data;
}

const asVersion = (row: { id: string; version: string; effective_on: string; body_sha256?: string; sha256?: string; body: WaiverBody }): WaiverVersion =>
  ({ id: row.id, version: row.version, effective_on: row.effective_on, sha256: row.sha256 || row.body_sha256 || "", body: row.body });

export function liveWaiver(sb: () => SupabaseClient): WaiverApi {
  return {
    sample: false,
    async current() {
      const data = check(await sb().rpc("reavers_waiver_current")) as { hacsa?: unknown } | null;
      return data ? { ...asVersion(data as never), hacsa: data.hacsa ? asVersion(data.hacsa as never) as never : null } : null;
    },
    async sign(p) { return check(await sb().rpc("reavers_waiver_sign", { p })) as SignResult; },
    async list() {
      return (check(await sb().from("reavers_app_waiver_signatures").select(LIST).order("signed_at", { ascending: false }).limit(5000)) || []) as unknown as WaiverSignature[];
    },
    async get(id) {
      const signature = check(await sb().from("reavers_app_waiver_signatures").select(`${LIST},signature_png`).eq("id", id).maybeSingle()) as unknown as WaiverSignature | null;
      if (!signature) return null;
      const ids = [signature.version_id, signature.hacsa_version_id].filter(Boolean) as string[];
      const rows = (check(await sb().from("reavers_app_waiver_versions").select("id,version,effective_on,body_sha256,body").in("id", ids)) || []) as never[];
      const find = (id: string | null) => (rows as { id: string }[]).find(r => r.id === id);
      const hacsa = find(signature.hacsa_version_id);
      return { signature, version: { ...asVersion(find(signature.version_id) as never), hacsa: hacsa ? asVersion(hacsa as never) as never : null } };
    },
    async voidIt(id, reason) { check(await sb().rpc("reavers_app_waiver_void", { p_id: id, p_reason: reason })); }
  };
}

/** Sample mode: the real text, signed copies kept in this browser only. */
export function demoWaiver(userId: string): WaiverApi {
  const KEY = "reavers-app-demo-waivers";
  const version: WaiverVersion = { id: "demo-version", version: "2026-12", effective_on: "2026-12-10", sha256: "sample", body: source as WaiverBody,
    hacsa: { id: "demo-hacsa", version: "2026-12", effective_on: "2026-12-10", sha256: "sample", body: hacsaSource as HacsaBody } };
  const load = (): WaiverSignature[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
  const save = (rows: WaiverSignature[]) => localStorage.setItem(KEY, JSON.stringify(rows));
  return {
    sample: true,
    async current() { return version; },
    async sign(p) {
      const id = crypto.randomUUID();
      const today = edmontonToday();
      const minor = isMinor(String(p.date_of_birth), today);
      const answers = (p.health_answers || {}) as Record<string, boolean>;
      const row = {
        ...(p as object), id, version_id: version.id, waiver_sha256: version.sha256, season: Number(today.slice(0, 4)), user_id: userId, source: "app",
        is_minor: minor, health_flagged: Object.values(answers).some(Boolean), ip_address: null, user_agent: navigator.userAgent,
        signed_at: new Date().toISOString(), voided_at: null, void_reason: null
      } as unknown as WaiverSignature;
      save([row, ...load()]);
      return { ok: true, id, receipt: receiptOf(id), signed_at: row.signed_at, is_minor: minor, waiver_sha256: version.sha256, version: version.version };
    },
    async list() { return load().map(({ signature_png: _png, ...r }) => r as WaiverSignature); },
    async get(id) { const s = load().find(r => r.id === id); return s ? { signature: s, version } : null; },
    async voidIt(id, reason) { save(load().map(r => r.id === id ? { ...r, voided_at: new Date().toISOString(), void_reason: reason } : r)); }
  };
}
