import type { Id, Session, Store, TableName, Tables } from "./types";
import { approvalState, canApprove } from "../lib/reimburse";
import type { Role } from "../lib/roles";
import { DEMO_TOURNAMENT_ID, demoWebsite } from "./website";
import { demoAttendance } from "./attendance";
import { demoAccess } from "./access";
import { demoFighterProfiles } from "./fighterProfiles";
import { DEMO_REMINDERS_KEY, demoReminders } from "./reminders";
import { DEMO_SOCIAL_KEY, demoSocial } from "./social";
import { levelsFor } from "../lib/pages";
import type { Counts, Method, TournamentFighter } from "../lib/tournaments";
import { LEDGER_CATEGORY, paymentRecord, ledgerLines, type Kind, type SquarePayment, type SquareOrder } from "../lib/square";

// Sample data for trying the app without signing in or before the database is set up. Nothing here reaches the database.
const KEY = "reavers-app-demo-v2";
const ME = "demo-user";
const today = new Date();
const day = (offset: number) => {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const year = today.getFullYear();
let counter = 0;
const id = () => `demo-${Date.now().toString(36)}-${(counter++).toString(36)}`;

type Db = { [K in TableName]: Tables[K][] };

function seed(): Db {
  const tx = (offset: number, description: string, amount_cents: number, category: string, source: "manual" | "csv" | "stripe" = "csv") =>
    ({ id: id(), date: day(offset), description, amount_cents, category, account: source === "stripe" ? "Stripe" : "Chequing", notes: null, receipt_path: null, source });
  return {
    transactions: [
      tx(-2, "Stripe: Fighter membership from Sam (sample)", 24000, "Dues", "stripe"),
      tx(-5, "Gym rent", -40000, "Venue"),
      tx(-9, "e-Transfer from Prairie Iron Works", 150000, "Sponsorship"),
      tx(-14, "Armour Bazaar: 2 loaner helmets", -86000, "Gear"),
      tx(-20, "Insurance premium", -62000, "Insurance"),
      tx(-33, "Fight Night tickets", 118000, "Fundraising"),
      tx(-36, "Gym rent", -40000, "Venue"),
      tx(-41, "Fuel to Calgary tournament", -18500, "Travel", "manual"),
      tx(-60, "Opening balance", 420000, "Opening balance", "manual")
    ],
    budgets: [
      { id: id(), year, category: "Dues", kind: "income", amount_cents: 360000 },
      { id: id(), year, category: "Sponsorship", kind: "income", amount_cents: 600000 },
      { id: id(), year, category: "Fundraising", kind: "income", amount_cents: 300000 },
      { id: id(), year, category: "Venue", kind: "expense", amount_cents: 480000 },
      { id: id(), year, category: "Gear", kind: "expense", amount_cents: 250000 },
      { id: id(), year, category: "Travel", kind: "expense", amount_cents: 200000 },
      { id: id(), year, category: "Insurance", kind: "expense", amount_cents: 70000 }
    ],
    payment_links: [
      { id: id(), title: "Fighter membership (yearly)", description: "Includes practice and loaner kit", url: "https://buy.stripe.com/test_reavers_dues", amount_cents: 24000, kind: "dues", active: true },
      { id: id(), title: "Support the Reavers", description: "Any amount, any time", url: "https://buy.stripe.com/test_reavers_donate", amount_cents: null, kind: "donation", active: true }
    ],
    reimbursements: [
      { id: id(), submitted_by: "demo-sam", submitter_name: "Sam (sample)", description: "Hockey tape and zip ties", amount_cents: 4280, category: "Gear", spent_on: day(-3), receipt_path: null, status: "submitted", decision_note: null },
      { id: id(), submitted_by: "demo-alex", submitter_name: "Alex (sample)", description: "Hotel deposit, Calgary", amount_cents: 31000, category: "Travel", spent_on: day(-6), receipt_path: null, status: "submitted", decision_note: null }
    ],
    reimbursement_approvals: [],
    sponsors: [
      { id: id(), name: "Prairie Iron Works (sample)", contact_name: "Dana", email: null, phone: null, website: null, stage: "signed", tier: "Gold", value_cents: 150000, in_kind: false, next_follow_up: day(45), renews_on: day(300), notes: "Logo on tabards", logo_url: null, blurb: "Custom steel and fabrication in Red Deer.", show_on_site: true, source: "app" },
      { id: id(), name: "Gaetz Ave Gym (sample)", contact_name: null, email: null, phone: null, website: null, stage: "proposal", tier: "In-kind", value_cents: 50000, in_kind: true, next_follow_up: day(3), renews_on: null, notes: "Offering free mat time", show_on_site: false, source: "app" },
      { id: id(), name: "Sylvan Lake Coffee Co. (sample)", contact_name: "Jo", email: "jo@example.com", phone: null, website: "https://example.com", stage: "prospect", tier: "Silver", value_cents: null, in_kind: false, next_follow_up: day(2), renews_on: null, notes: "From the website sponsor form:\nWe'd love our logo at your spring tournament.", show_on_site: false, source: "website", created_at: new Date().toISOString() },
      { id: id(), name: "Central Alberta Welding (sample)", contact_name: null, email: null, phone: null, website: null, stage: "contacted", tier: null, value_cents: null, in_kind: false, next_follow_up: day(-1), renews_on: null, notes: null }
    ],
    sponsor_deliverables: [],
    grants: [
      { id: id(), name: "Community Initiatives Program (sample)", funder: "Government of Alberta", stage: "drafting", amount_cents: 2500000, deadline: day(40), report_due: null, link: null, notes: "Loaner armour for new fighters" }
    ],
    compliance: [
      { id: id(), title: "Society annual return", authority: "Alberta Corporate Registry", due: day(18), recurrence: "yearly", owner: "Secretary", done_on: null, link: null, notes: null },
      { id: id(), title: "Liability insurance renewal", authority: "Insurer", due: day(52), recurrence: "yearly", owner: "Treasurer", done_on: null, link: null, notes: null },
      { id: id(), title: "50/50 licence report", authority: "AGLC", due: day(-4), recurrence: "once", owner: "Treasurer", done_on: null, link: null, notes: null }
    ],
    gear: [
      { id: id(), code: "RDR-H01", name: "Loaner helmet, size L", kind: "Helmet", condition: "good", last_inspected: day(-30), holder_name: "Jordan (sample)", holder_user: null, checked_out_on: day(-10), notes: null },
      { id: id(), code: "RDR-S03", name: "Heater shield", kind: "Shield", condition: "worn", last_inspected: day(-200), holder_name: null, holder_user: null, checked_out_on: null, notes: "Re-strap before next season" },
      { id: id(), code: "RDR-G02", name: "Gauntlets, pair", kind: "Gauntlets", condition: "good", last_inspected: day(-12), holder_name: null, holder_user: null, checked_out_on: null, notes: null }
    ],
    gear_log: [],
    waivers: [],
    incidents: [],
    site_content: [],
    site_content_history: [],
    qr_codes: [
      { id: id(), title: "Pay at the table", note: "Open pay page: visitor fees, stickers, cards", url: "https://app.reddeerreavers.com/#/buy", created_at: new Date().toISOString() }
    ],
    site_links: [
      { id: id(), section: "top", position: 1, label: "Join a practice", note: "New fighters welcome. Come watch or try it.", url: "training.html#start", icon: "swords", style: "ember", visible: true },
      { id: id(), section: "top", position: 2, label: "Upcoming events", note: "Tournaments, demos and where to see us next.", url: "events.html", icon: "banner", style: "plain", visible: true },
      { id: id(), section: "top", position: 3, label: "Donate", note: "Help keep the club in steel.", url: "https://square.link/u/XXDDkFCX", icon: "heart", style: "gilt", visible: true },
      { id: id(), section: "follow", position: 1, label: "Instagram", note: "@reddeerreavers", url: "https://www.instagram.com/reddeerreavers", icon: "instagram", style: "plain", visible: true },
      { id: id(), section: "follow", position: 2, label: "Facebook", note: "Red Deer Reavers", url: "https://www.facebook.com/profile.php?id=61596791313165", icon: "facebook", style: "plain", visible: true },
      { id: id(), section: "follow", position: 3, label: "Discord", note: "Chat with the crew", url: "https://discord.gg/qzcBpnj8z4", icon: "discord", style: "plain", visible: true },
      { id: id(), section: "contact", position: 1, label: "Email us", note: "info@reddeerreavers.com", url: "mailto:info@reddeerreavers.com", icon: "quill", style: "plain", visible: true }
    ],
    ...squareSeed(),
    ...signupSeed(),
    ...tournamentSeed()
  };
}

/** Sign-ups for the sample tournament: fighters paid on Square, visitors, a free volunteer and one still at Square's page. */
function signupSeed(): Pick<Db, "event_signups" | "event_tickets" | "event_registrations"> {
  const signup = { id: id(), event_id: DEMO_TOURNAMENT_ID, title: "Reavers Winter Brawl (sample)", event_date: day(24), start_time: "10:00", location: "Springbrook Archery Centre", intro: "Fighters: register by the Wednesday before so we can build the brackets. Bring your authorization card. Visitors are welcome all day.", open: true, closes_on: day(20), capacity: 120, ask_phone: false, ask_club: true };
  const ticket = (title: string, kind: Tables["event_tickets"]["kind"], price_cents: number, extra: Partial<Tables["event_tickets"]> = {}): Tables["event_tickets"] =>
    ({ id: id(), signup_id: signup.id, title, kind, description: null, price_cents, capacity: null, max_per_order: 1, active: true, sort_order: 0, ...extra });
  const tickets = [
    ticket("Fighter registration", "tournament", 4000, { description: "One fighter, all day. Buhurt and duels.", capacity: 32, sort_order: 1 }),
    ticket("Visitor", "visitor", 1000, { description: "Spectator entry. Kids under 12 free at the door.", max_per_order: 6, sort_order: 2 }),
    ticket("Volunteer (free)", "other", 0, { description: "Help with the lists, marshalling or the gate.", capacity: 10, sort_order: 3 })
  ];
  const [fighter, visitor, volunteer] = tickets;
  const reg = (t: Tables["event_tickets"], name: string, status: Tables["event_registrations"]["status"], extra: Partial<Tables["event_registrations"]> = {}): Tables["event_registrations"] => ({
    id: id(), signup_id: signup.id, ticket_id: t.id, ticket_title: t.title, kind: t.kind, quantity: 1, amount_cents: t.price_cents, name,
    email: `${name.split(" ")[0].toLowerCase()}@example.com`, phone: null, club: null, note: null, status,
    paid_via: status === "paid" ? "square" : null, square_order_id: null, square_payment_id: null,
    paid_at: status === "paid" ? `${day(-2)}T18:00:00Z` : null, checked_in_at: null, created_at: `${day(-3)}T18:00:00Z`, ...extra
  });
  const registrations = [
    reg(fighter, "Riley Hart (sample)", "paid", { club: "Red Deer Reavers" }),
    reg(fighter, "Morgan Vale (sample)", "paid", { club: "Calgary Iron Wolves", note: "Duels only, please." }),
    reg(fighter, "Jesse Kaur (sample)", "paid", { club: "Edmonton Steel" }),
    reg(fighter, "Avery Stone (sample)", "pending", { club: "Lethbridge Longswords", created_at: new Date().toISOString() }),
    reg(visitor, "Pat Lee (sample)", "paid", { quantity: 3, amount_cents: 3000 }),
    reg(visitor, "Sam Ortiz (sample)", "paid", { quantity: 2, amount_cents: 2000 }),
    reg(volunteer, "Casey (sample)", "free", { email: null })
  ];
  return { event_signups: [signup], event_tickets: tickets, event_registrations: registrations };
}

/**
 * Two editions of the Red Deer Rumble with sample names. 2026 has RUMBLE-2026's real totals (37 fighters, 16 divisions,
 * 159 fights, $1,000 in fees expected and $840 received, 94 visitors) so the screens show true numbers; 2025 is made up
 * for the year-over-year view.
 */
function tournamentSeed(): Pick<Db, "tournaments" | "tournament_fighters" | "tournament_sales" | "tournament_expenses" | "tournament_cash_boxes"> {
  const firsts = ["Astrid", "Bjorn", "Cora", "Dag", "Elin", "Finn", "Greta", "Hakon", "Ingrid", "Jarl", "Kari", "Leif", "Maja", "Nils", "Oda", "Per", "Runa", "Sven", "Tove", "Ulf"];
  const lasts = ["Berg", "Dahl", "Eklund", "Falk", "Hagen", "Lund", "Moen", "Nyberg", "Rask", "Strand"];
  const clubs = ["Red Deer Reavers", "Calgary Iron", "Edmonton Wardens", "Lethbridge Blackguard", "Winnipeg Fury"];
  const divisions = ["Men's 1v1 longsword", "Women's 1v1", "Sword and shield", "Polearm", "5v5", "Duel"];
  let i = 0;
  const person = () => { const p = i++; return `${firsts[p % firsts.length]} ${lasts[(p + Math.floor(p / firsts.length)) % lasts.length]} (sample)`; };
  const fighters = (tid: string, groups: [TournamentFighter["status"], Method | null, number, number][]): TournamentFighter[] =>
    groups.flatMap(([status, method, count, fee]) => Array.from({ length: count }, (_, n) => {
      const pay = status === "paid" || status === "owes";
      return { id: id(), tournament_id: tid, name: person(), club: clubs[(i + n) % clubs.length], divisions: divisions[i % divisions.length],
        fee_cents: pay ? fee : 0, method, paid_cents: status === "paid" ? fee : 0, status, square_payment_id: null, note: null };
    }));
  const t26 = id(), t25 = id();
  const base = { venue: "Westerner Park (sample)", fighter_fee_cents: 4000, notes: null, rounds: null, clubs_attending: null };
  const tournaments: Tables["tournaments"][] = [
    { ...base, id: t26, code: "RUMBLE-2026", name: "Red Deer Rumble", year: 2026, starts_on: "2026-11-14", ends_on: "2026-11-15",
      fighters_count: 37, divisions: 16, fights: 159, rounds: 412, clubs_attending: 9,
      spectators: [{ day: "Saturday", count: 52 }, { day: "Sunday", count: 42 }], stream_viewers: 189, stream_minutes: 21 * 60 + 50,
      podiums: [{ division: "Men's 1v1 longsword", first: "Bjorn Dahl (sample)", second: "Finn Rask (sample)", third: "Ulf Moen (sample)" }] },
    { ...base, id: t25, code: "RUMBLE-2025", name: "Red Deer Rumble", year: 2025, starts_on: "2025-11-15", ends_on: "2025-11-16",
      fighters_count: 28, divisions: 11, fights: 112, rounds: 290, clubs_attending: 6, fighter_fee_cents: 3500,
      spectators: [{ day: "Saturday", count: 40 }, { day: "Sunday", count: 31 }], stream_viewers: 120, stream_minutes: 14 * 60, podiums: [] }
  ];
  const tournament_fighters = [
    ...fighters(t26, [["paid", "etransfer", 15, 4000], ["owes", "etransfer", 3, 4000], ["paid", "cash", 6, 4000], ["owes", "cash", 1, 4000], ["not_needed", null, 22, 0], ["waived", null, 9, 0]]),
    ...fighters(t25, [["paid", "etransfer", 12, 3500], ["paid", "cash", 6, 3500], ["owes", "cash", 2, 3500], ["not_needed", null, 8, 0]])
  ];
  const sale = (tid: string, item: string, quantity: number, price_cents: number, method: Method, sold_on: string): Tables["tournament_sales"] =>
    ({ id: id(), tournament_id: tid, item, quantity, price_cents, method, sold_on, square_item_id: null, square_payment_id: null, note: null });
  const tournament_sales = [
    sale(t26, "Event visitor fee", 40, 1000, "cash", "2026-11-14"), sale(t26, "Event visitor fee", 12, 1000, "credit", "2026-11-14"),
    sale(t26, "Event visitor fee", 30, 1000, "cash", "2026-11-15"), sale(t26, "Event visitor fee", 12, 1000, "credit", "2026-11-15"),
    sale(t26, "Under 10 visitor", 9, 0, "cash", "2026-11-14"),
    sale(t26, "Fighter trading cards", 12, 200, "cash", "2026-11-14"), sale(t26, "Complete set of cards", 3, 1000, "credit", "2026-11-15"),
    sale(t26, "Small sticker", 8, 100, "cash", "2026-11-14"), sale(t26, "Medium sticker", 5, 200, "cash", "2026-11-15"),
    sale(t26, "Large sticker", 5, 300, "cash", "2026-11-15"), sale(t26, "Reavers stickers 2-pack", 4, 500, "credit", "2026-11-14"),
    sale(t25, "Event visitor fee", 71, 1000, "cash", "2025-11-15"), sale(t25, "Small sticker", 20, 100, "cash", "2025-11-15")
  ];
  const cost = (tid: string, category: Tables["tournament_expenses"]["category"], description: string, amount_cents: number, method: Method, from_cash_box = false, covered_by: string | null = null): Tables["tournament_expenses"] =>
    ({ id: id(), tournament_id: tid, category, description, amount_cents, method, spent_on: null, from_cash_box, out_of_pocket: Boolean(covered_by), covered_by });
  const tournament_expenses = [
    cost(t26, "venue", "Hall rental (sample)", 60000, "etransfer"), cost(t26, "prizes", "Medals (sample)", 18000, "etransfer"),
    cost(t26, "printing", "Brackets and posters (sample)", 4500, "debit"), cost(t26, "food", "Pizza for volunteers (sample)", 6500, "cash", true),
    cost(t26, "gear", "Tape and zip ties (sample)", 10000, "debit", false, "Sample volunteer"),
    cost(t25, "venue", "Hall rental (sample)", 55000, "etransfer"), cost(t25, "prizes", "Medals (sample)", 15000, "etransfer")
  ];
  const box = (tid: string, name: string, opening: Counts, closing: Counts): Tables["tournament_cash_boxes"] =>
    ({ id: id(), tournament_id: tid, name, opening, closing, counted: true, keep_float_cents: null, counted_by: "Sample counter", note: null });
  const tournament_cash_boxes = [
    box(t26, "Door", { "2000": 2, "1000": 4, "500": 4, "200": 5, "100": 10 }, { "10000": 2, "5000": 3, "2000": 21, "1000": 14, "500": 9, "200": 7, "100": 12 }),
    box(t26, "Merch table", { "500": 4, "200": 5, "100": 10, "25": 20 }, { "2000": 1, "1000": 2, "500": 6, "200": 9, "100": 14, "25": 24 })
  ];
  return { tournaments, tournament_fighters, tournament_sales, tournament_expenses, tournament_cash_boxes };
}

const monthIso = (offset: number) => {
  const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

/** A month of sample Square activity: an event day at the card reader, online registrations and dues. */
function squareSeed(): Pick<Db, "square_items" | "square_payments" | "dues" | "dues_exemptions"> {
  const item = (title: string, kind: Kind, price_cents: number, extra: Partial<Tables["square_items"]> = {}) =>
    ({ id: id(), title, kind, description: null, price_cents, max_quantity: 1, public: true, active: true, sort_order: 0, in_store: kind === "sticker" || kind === "trading_card", image_url: null, ...extra });
  const square_items = [
    item("Tournament registration", "tournament", 4000, { description: "One fighter, one tournament day. Bring your own kit or ask about loaners.", sort_order: 1 }),
    item("Event visitor fee", "visitor", 500, { description: "Spectator entry for a Reavers event. Kids under 12 free.", max_quantity: 10, sort_order: 2 }),
    item("Reavers sticker", "sticker", 300, { description: "Weatherproof vinyl crest sticker.", max_quantity: 20, sort_order: 3 }),
    item("Reavers sticker 2-pack", "sticker", 500, { description: "Two crest stickers: one for you, one for a friend.", max_quantity: 20, sort_order: 3 }),
    item("Fighter trading cards (pack of 5)", "trading_card", 500, { description: "Five random Reavers fighter cards.", max_quantity: 20, sort_order: 4 }),
    item("Monthly dues", "dues", 3000, { description: "Practice, coaching and team armour for the month.", public: false, sort_order: 5 })
  ];
  const known = square_items.map(i => ({ title: i.title, kind: i.kind }));
  const pay = (n: number, offset: number, total: number, fee: number, lines: [string, number, number][], meta?: Record<string, string>, email?: string): Tables["square_payments"] => {
    const p: SquarePayment = { id: `sq-demo-${n}`, status: "COMPLETED", created_at: `${day(offset)}T19:${String(10 + n).padStart(2, "0")}:00Z`, order_id: `ord-${n}`, total_money: { amount: total }, processing_fee: [{ amount_money: { amount: fee } }], buyer_email_address: email ?? null, receipt_url: "https://squareup.com/receipt/preview/sample" };
    const o: SquareOrder = { id: `ord-${n}`, metadata: meta ?? null, line_items: lines.map(([name, q, amt]) => ({ name, quantity: String(q), total_money: { amount: amt } })) };
    return { id: id(), refunded_cents: 0, ...paymentRecord(p, o, known) } as Tables["square_payments"];
  };
  const square_payments = [
    pay(1, -1, 4000, 116, [["Tournament registration", 1, 4000]], { reavers_kind: "tournament", buyer_name: "Riley Hart (sample)" }, "riley@example.com"),
    pay(2, -1, 3000, 87, [["Monthly dues", 1, 3000]], { reavers_kind: "dues", buyer_name: "Sam Okafor (sample)", user_id: "00000000-0000-0000-0000-0000000000a1", dues_month: monthIso(0).slice(0, 7) }, "sam@example.com"),
    pay(3, -4, 1500, 40, [["Event visitor fee", 3, 1500]]),
    pay(4, -4, 1400, 37, [["Reavers sticker", 3, 900], ["Fighter trading cards (pack of 5)", 1, 500]]),
    pay(5, -4, 600, 16, [["Reavers sticker", 2, 600]]),
    pay(6, -4, 1000, 27, [["Event visitor fee", 2, 1000]]),
    pay(7, -4, 3000, 80, [["Monthly dues", 1, 3000]]),
    pay(8, -6, 4000, 116, [["Tournament registration", 1, 4000]], { reavers_kind: "tournament", buyer_name: "Morgan Vale (sample)" }, "morgan@example.com"),
    pay(9, -12, 2000, 54, [["Custom amount", 1, 2000]])
  ];
  const due = (member_key: string, member_name: string, offset: number, method: Tables["dues"]["method"], square_payment_id: string | null = null): Tables["dues"] =>
    ({ id: id(), member_key, member_name, member_user: null, month: monthIso(offset), amount_cents: method === "waived" ? 0 : 3000, method, paid_on: day(offset * 30 - 2), square_payment_id, note: null });
  const dues = [
    { ...due("user:00000000-0000-0000-0000-0000000000a1", "Sam Okafor (sample)", 0, "square", "sq-demo-2"), member_user: "00000000-0000-0000-0000-0000000000a1", paid_on: day(-1) },
    due("membership:m1", "Garrett (sample)", 0, "cash"),
    due("membership:m1", "Garrett (sample)", -1, "etransfer"),
    due("membership:m2", "Casey (sample)", -1, "square"),
    due("membership:m2", "Casey (sample)", -2, "square"),
    due("membership:m1", "Garrett (sample)", -2, "cash")
  ];
  const dues_exemptions = [{ id: id(), member_key: "membership:m3", member_name: "Drew (sample)", reason: "Volunteer coach", starts_month: monthIso(-1), ends_month: null }];
  return { square_items, square_payments, dues, dues_exemptions };
}

function withSquareLedger(db: Db): Db {
  for (const p of db.square_payments) for (const l of ledgerLines(p)) db.transactions.push({ id: id(), receipt_path: null, ...l });
  return db;
}

function load(): Db {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return { ...withSquareLedger(seed()), ...JSON.parse(saved) };
  } catch { /* private mode or blocked storage: fall back to fresh sample data */ }
  return withSquareLedger(seed());
}

export function demoStore(role: Role = "finance"): Store {
  const db = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* ignore */ } };
  const session: Session = { mode: "demo", userId: ME, name: "Demo Treasurer", email: "demo@reddeerreavers.com", role, pages: levelsFor(role) };
  const rows = <T extends TableName>(t: T) => db[t] as Tables[T][];
  const logSite = (row: Tables["site_content"], previous: string | null) => {
    db.site_content_history.unshift({ id: id(), page: row.page, key: row.key, kind: row.kind, value: row.value ?? null, previous, original: row.original, changed_at: new Date().toISOString() });
  };
  return {
    session,
    async list(t) {
      const list = structuredClone(rows(t));
      if (t === "transactions") (list as Tables["transactions"][]).sort((a, b) => b.date.localeCompare(a.date));
      return list;
    },
    async insert(t, row) {
      const full = { id: id(), ...row } as Tables[typeof t];
      if (t === "site_content") logSite(full as Tables["site_content"], null);
      if (t === "waivers") Object.assign(full, { user_id: ME, signed_at: new Date().toISOString() });
      if (t === "reimbursements") Object.assign(full, { submitted_by: ME, status: "submitted" });
      rows(t).unshift(full);
      save();
      return structuredClone(full);
    },
    async insertMany(t, list) {
      for (const row of list) rows(t).unshift({ id: id(), ...row } as Tables[typeof t]);
      save();
      return list.length;
    },
    async update(t, rowId, patch) {
      const row = rows(t).find(r => (r as { id: Id }).id === rowId);
      if (t === "site_content" && row) logSite({ ...(row as Tables["site_content"]), ...(patch as object) }, (row as Tables["site_content"]).value);
      if (row) Object.assign(row, patch);
      save();
    },
    async remove(t, rowId) {
      const gone = t === "site_content" ? db.site_content.find(r => r.id === rowId) : undefined;
      if (gone) logSite({ ...gone, value: null as unknown as string }, gone.value);
      (db[t] as { id: Id }[]) = (db[t] as { id: Id }[]).filter(r => r.id !== rowId);
      save();
    },
    async approveClaim(claimId) {
      const claim = db.reimbursements.find(c => c.id === claimId);
      if (!claim) throw new Error("Claim not found");
      const approvers = db.reimbursement_approvals.filter(a => a.reimbursement_id === claimId).map(a => a.approver);
      // Demo has one person, so a second approval is simulated as another treasurer.
      const me = approvers.includes(ME) ? "demo-second-approver" : ME;
      if (!canApprove(claim, me, approvers)) throw new Error("You cannot approve this claim");
      db.reimbursement_approvals.push({ reimbursement_id: claimId, approver: me });
      if (approvalState(claim.amount_cents, [...approvers, me]).approved) claim.status = "approved";
      save();
      return claim.status;
    },
    async payClaim(claimId, paidOn) {
      const claim = db.reimbursements.find(c => c.id === claimId);
      if (!claim || claim.status !== "approved") throw new Error("Only approved claims can be paid");
      db.transactions.unshift({
        id: id(), date: paidOn, description: `Reimbursement: ${claim.submitter_name} - ${claim.description}`,
        amount_cents: -claim.amount_cents, category: claim.category, account: "Chequing", notes: null,
        receipt_path: claim.receipt_path, source: "reimbursement"
      });
      claim.status = "paid";
      save();
    },
    async rejectClaim(claimId, note) {
      const claim = db.reimbursements.find(c => c.id === claimId);
      if (claim) Object.assign(claim, { status: "rejected", decision_note: note });
      save();
    },
    async uploadReceipt(file) { return `demo/${file.name}`; },
    async uploadSiteImage(file) {
      // Sample mode keeps the picture in the browser only (the live site accepts only https addresses).
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read the image"));
        reader.readAsDataURL(file);
      });
    },
    async uploadSponsorLogo(file) {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read the image"));
        reader.readAsDataURL(file);
      });
    },
    async receiptUrl() { return null; },
    website: demoWebsite(),
    attendance: demoAttendance(),
    access: demoAccess(),
    fighterProfiles: demoFighterProfiles(),
    reminders: demoReminders(),
    social: demoSocial(),
    async checkout(req) {
      // Sample mode has no Square: the payment "goes through" at once, the way the webhook would record it.
      const item = db.square_items.find(i => i.id === req.item_id);
      if (!item) throw new Error("That item isn't for sale any more.");
      const n = Date.now();
      const total = item.price_cents * req.quantity;
      const meta: Record<string, string> = { reavers_kind: item.kind, buyer_name: req.buyer_name };
      if (item.kind === "dues" && req.dues_month) meta.dues_month = req.dues_month.slice(0, 7);
      const rec = paymentRecord(
        { id: `sq-demo-${n}`, status: "COMPLETED", created_at: new Date().toISOString(), order_id: `ord-${n}`, total_money: { amount: total }, processing_fee: [{ amount_money: { amount: Math.round(total * 0.029) } }], buyer_email_address: req.buyer_email },
        { id: `ord-${n}`, metadata: meta, line_items: [{ name: item.title, quantity: String(req.quantity), total_money: { amount: total }, metadata: { reavers_kind: item.kind } }] });
      rec.member_user = ME;
      db.square_payments.unshift({ id: id(), refunded_cents: 0, ...rec } as Tables["square_payments"]);
      for (const l of ledgerLines(rec)) db.transactions.unshift({ id: id(), receipt_path: null, ...l });
      if (rec.kind === "dues" && rec.dues_month) {
        const key = db.dues.find(d => d.member_user === rec.member_user)?.member_key || `user:${rec.member_user}`;
        if (!db.dues.some(d => d.member_key === key && d.month === rec.dues_month))
          db.dues.unshift({ id: id(), member_key: key, member_name: req.buyer_name, member_user: rec.member_user, month: rec.dues_month, amount_cents: total, method: "square", paid_on: day(0), square_payment_id: rec.square_payment_id, note: null });
      }
      save();
      return `${window.location.href.split("#")[0]}#/pay?paid=1`;
    },
    async setPaymentKind(payId, kind) {
      const p = db.square_payments.find(x => x.id === payId);
      if (!p) throw new Error("Payment not found");
      p.kind = kind;
      p.items = p.items.map(i => ({ ...i, kind }));
      for (const t of db.transactions) if (t.external_id?.startsWith(`square-${p.square_payment_id}-`) && !t.external_id.endsWith("-fee")) t.category = LEDGER_CATEGORY[kind];
      save();
    },
    async signOut() { try { localStorage.removeItem(KEY); localStorage.removeItem("reavers-app-website-demo-v1"); localStorage.removeItem("reavers-app-attendance-demo-v1"); localStorage.removeItem("reavers-app-access-demo-v1"); localStorage.removeItem("reavers-app-fighter-profiles-demo-v1"); localStorage.removeItem(DEMO_REMINDERS_KEY); localStorage.removeItem(DEMO_SOCIAL_KEY); } catch { /* ignore */ } }
  };
}
