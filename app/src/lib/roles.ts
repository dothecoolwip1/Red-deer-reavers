/**
 * The club's tiers, from the bylaws (see migration 20261209000000_reavers_app_club_tiers.sql):
 * finance = admin (President, Treasurer), exec = the executive (adds the Secretary), officer = any other office or a
 * BuhurtOS team captain, member, probation = a member in their first 3 months.
 */
export type Role = "finance" | "exec" | "officer" | "member" | "probation" | "none";
export type Action =
  | "money.view" | "money.edit" | "money.approve" | "records.view" | "records.edit" | "self.basic" | "self.use" | "access.manage" | "club";

export const ROLES: Role[] = ["finance", "exec", "officer", "member", "probation", "none"];
export const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as string[]).includes(v);

export function roleFrom(flags: { finance: boolean; exec: boolean; officer?: boolean; member: boolean; probation?: boolean }): Role {
  if (flags.finance) return "finance";
  if (flags.exec) return "exec";
  if (flags.officer) return "officer";
  if (!flags.member) return "none";
  return flags.probation ? "probation" : "member";
}

const RANK: Record<Role, number> = { none: 0, probation: 1, member: 2, officer: 3, exec: 4, finance: 5 };
const NEEDS: Record<Action, Role> = {
  // Club meetings, joining and notices: anyone signed in (the database decides what each person sees and does there).
  club: "none",
  "self.basic": "probation",
  "self.use": "member",
  "records.view": "exec",
  "records.edit": "exec",
  "money.view": "exec",
  "money.edit": "finance",
  "money.approve": "finance",
  "access.manage": "finance"
};

/** What the screens show. The database enforces the same rules with row-level security; this only hides buttons. */
export const can = (role: Role, action: Action) => RANK[role] >= RANK[NEEDS[action]];

export const ROLE_LABEL: Record<Role, string> = {
  finance: "Admin", exec: "Executive", officer: "Officer", member: "Member", probation: "Probation", none: "Not on the team"
};
