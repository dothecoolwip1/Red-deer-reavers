// What the reavers-square-webhook function does with one verified Square event, with the database and Square passed in so it can be
// tested without Deno, Supabase or Square (squareWebhook.test.ts). The Deno entry point is ../reavers-square-webhook/index.ts.
import { duesKey, ledgerLines, paymentRecord, type PaymentRecord, type SquareOrder, type SquarePayment } from "./square.ts";

// The slice of supabase-js used here. Loose on purpose: the real client's types are much richer than this file needs.
// deno-lint-ignore no-explicit-any
type Query = any;
export type Db = { from(table: string): Query };
export type Deps = {
  db: Db;
  /** The order from Square, or null when Square could not be read. */
  readOrder: (orderId: string) => Promise<SquareOrder | null>;
};

const fail = (what: string, message: string) => new Response(`${what}: ${message}`, { status: 500 }); // Square retries on 5xx

/** Dues paid from the app say which month and who. Card-reader dues have neither: treasury assigns them on the Dues page. */
const duesWanted = (r: PaymentRecord) => Boolean(r.dues_month && (r.member_user || r.buyer_name));

async function writeDues(db: Db, r: PaymentRecord): Promise<{ error: { message: string } | null }> {
  const prior = r.member_user
    ? (await db.from("reavers_app_dues").select("member_key").eq("member_user", r.member_user).limit(1).maybeSingle()).data?.member_key
    : null;
  return await db.from("reavers_app_dues").upsert({
    member_key: duesKey(r, prior), member_name: r.buyer_name || r.buyer_email || "Square customer", member_user: r.member_user,
    month: r.dues_month, amount_cents: r.amount_cents, method: "square", paid_on: r.paid_at.slice(0, 10), square_payment_id: r.square_payment_id,
    created_by: null
  }, { onConflict: "member_key,month", ignoreDuplicates: true });
}

export async function recordPayment({ db, readOrder }: Deps, p: SquarePayment): Promise<Response> {
  if (p.status !== "COMPLETED") return new Response("Not completed yet", { status: 200 });
  const order = p.order_id ? await readOrder(p.order_id) : null;
  if (p.order_id && !order) return fail("Order read", p.order_id);
  const items = await db.from("reavers_app_square_items").select("title,kind");
  if (items.error) return fail("Item list read", items.error.message);   // filing without it would guess the kind
  const r = paymentRecord(p, order, items.data || []);

  // Square sends several events per payment. The first completed one files it; later ones only refresh the fee and receipt,
  // so a kind treasury corrected by hand stays corrected.
  const { data: existing, error: readError } = await db.from("reavers_app_square_payments").select("id,kind").eq("square_payment_id", r.square_payment_id).maybeSingle();
  if (readError) return fail("Payment read", readError.message);
  if (existing) {
    const saved = await db.from("reavers_app_square_payments").update({ status: r.status, fee_cents: r.fee_cents, receipt_url: r.receipt_url }).eq("id", existing.id);
    if (saved.error) return fail("Payment write", saved.error.message);
    // The fee can arrive after the first event; book it once it is known.
    const fee = ledgerLines(r).filter(l => l.external_id.endsWith("-fee"));
    if (fee.length) {
      const booked = await db.from("reavers_app_transactions").upsert(fee, { onConflict: "external_id", ignoreDuplicates: true });
      if (booked.error) return fail("Fee write", booked.error.message);   // a 200 would stop Square retrying and lose the fee
    }
    // A dues write that failed after the payment was filed is finished by Square's retry (the kind as filed, so treasury's correction holds).
    if (existing.kind === "dues" && duesWanted(r)) {
      const { data: filed, error } = await db.from("reavers_app_dues").select("id").eq("square_payment_id", r.square_payment_id).limit(1).maybeSingle();
      if (error) return fail("Dues read", error.message);
      if (!filed) {
        const dues = await writeDues(db, r);
        if (dues.error) return fail("Dues write", dues.error.message);
      }
    }
    return new Response("Updated", { status: 200 });
  }

  // The ledger first: the payment row is what marks a payment as filed, so it is only written once its ledger lines are in. Otherwise a
  // ledger write that failed would be retried by Square as an "existing" payment and its income never booked. Lines are idempotent by external_id.
  const ledger = await db.from("reavers_app_transactions").upsert(ledgerLines(r), { onConflict: "external_id", ignoreDuplicates: true });
  if (ledger.error) return fail("Ledger write", ledger.error.message);
  const saved = await db.from("reavers_app_square_payments").upsert(r, { onConflict: "square_payment_id", ignoreDuplicates: true });
  if (saved.error) return fail("Payment write", saved.error.message);

  // Dues point at the payment row, so they come after it.
  if (r.kind === "dues" && duesWanted(r)) {
    const dues = await writeDues(db, r);
    if (dues.error) return fail("Dues write", dues.error.message);
  }
  return new Response("Recorded", { status: 200 });
}

export type SquareRefund = { id: string; status: string; payment_id: string; amount_money?: { amount?: number }; created_at: string; updated_at?: string };

export async function recordRefund({ db }: Pick<Deps, "db">, f: SquareRefund): Promise<Response> {
  if (f.status !== "COMPLETED") return new Response("Refund not completed yet", { status: 200 });
  const amount = Number(f.amount_money?.amount ?? 0);
  // Two refunds of one payment can arrive at once. Each adds itself only if the total is still the one it read (compare and set),
  // otherwise it reads again, so neither overwrites the other.
  type Pay = { id: string; refunds: Record<string, number> | null; refunded_cents: number | null; summary: string | null; buyer_name: string | null };
  let pay: Pay | null = null;
  for (let attempt = 0; ; attempt++) {
    const read = await db.from("reavers_app_square_payments").select("id,refunds,refunded_cents,summary,buyer_name").eq("square_payment_id", f.payment_id).maybeSingle();
    if (read.error) return fail("Payment read", read.error.message);
    pay = read.data as Pay | null;
    if (!pay) break;
    const refunds = { ...(pay.refunds || {}), [f.id]: amount };
    const total = Object.values(refunds).reduce((s, n) => s + Number(n), 0);
    const up = await db.from("reavers_app_square_payments").update({ refunds, refunded_cents: total })
      .eq("id", pay.id).eq("refunded_cents", Number(pay.refunded_cents ?? 0)).select("id");
    if (up.error) return fail("Payment update", up.error.message);
    if ((up.data || []).length) break;
    if (attempt >= 4) return fail("Payment update", "the payment kept changing; Square will retry");
  }
  const ledger = await db.from("reavers_app_transactions").upsert({
    date: (f.updated_at || f.created_at).slice(0, 10), description: `Square refund${pay?.buyer_name ? ` to ${pay.buyer_name}` : ""}`,
    amount_cents: -amount, category: "Other", account: "Square", notes: pay?.summary || null, source: "square", external_id: `square-refund-${f.id}`
  }, { onConflict: "external_id", ignoreDuplicates: true });
  if (ledger.error) return fail("Ledger write", ledger.error.message);
  return new Response("Refund recorded", { status: 200 });
}
