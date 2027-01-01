// Records every completed Square payment (online checkouts and card-reader sales) in the Reavers app: the Square sales
// list, the ledger ("Square" account, with Square's fee as its own line) and, for dues, the dues table. Refunds too.
// Square signs its own requests, so this function must be reachable without a Supabase sign-in (see app/README.md).
// Secrets: SQUARE_ACCESS_TOKEN, SQUARE_WEBHOOK_SIGNATURE_KEY, SQUARE_WEBHOOK_URL (the exact notification URL entered in
// Square), optional SQUARE_ENVIRONMENT=sandbox and SQUARE_VERSION.
// Square events to subscribe to: payment.created, payment.updated, refund.created, refund.updated.
import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { validSignature, type SquareOrder, type SquarePayment } from "../_shared/square.ts";
import { recordPayment, recordRefund, type SquareRefund } from "../_shared/squareWebhook.ts";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
const SQUARE_API = Deno.env.get("SQUARE_ENVIRONMENT") === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";

async function square<T>(path: string): Promise<T | null> {
  const res = await fetch(`${SQUARE_API}${path}`, {
    headers: { Authorization: `Bearer ${Deno.env.get("SQUARE_ACCESS_TOKEN") ?? ""}`, "Square-Version": Deno.env.get("SQUARE_VERSION") ?? "2026-09-16" }
  });
  if (!res.ok) { console.error("Square read failed", path, res.status, await res.text()); return null; }
  return await res.json() as T;
}

const deps = { db, readOrder: async (id: string) => (await square<{ order: SquareOrder }>(`/v2/orders/${encodeURIComponent(id)}`))?.order ?? null };

Deno.serve(async req => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const body = await req.text();
  const ok = await validSignature(Deno.env.get("SQUARE_WEBHOOK_SIGNATURE_KEY") ?? "", Deno.env.get("SQUARE_WEBHOOK_URL") ?? "", body, req.headers.get("x-square-hmacsha256-signature"));
  if (!ok) return new Response("Bad signature", { status: 401 });

  let event: { type?: string; data?: { object?: { payment?: SquarePayment; refund?: SquareRefund } } };
  try { event = JSON.parse(body); } catch { return new Response("Bad JSON", { status: 400 }); }
  const obj = event.data?.object;
  if ((event.type === "payment.created" || event.type === "payment.updated") && obj?.payment) return await recordPayment(deps, obj.payment);
  if ((event.type === "refund.created" || event.type === "refund.updated") && obj?.refund) return await recordRefund(deps, obj.refund);
  return new Response("Ignored", { status: 200 });
});
