import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "../lib/roles";
import type { Access, PageId } from "../lib/pages";

// Who can see and use each staff page. Treasury sets overrides in reavers_app_page_access; the database applies them to
// every page's tables (migration 20261111000000_reavers_app_page_access.sql), so this screen is not just hiding menu items.

export type AccessPerson = { user_id: string; name: string; role: Role };
export type PageAccessRow = { user_id: string; page: PageId; access: Access; set_at?: string };
/** A role the team's executives named themselves (BuhurtOS team_custom_roles), like a Discord role: a name, a colour, what it
 * opens on each page, and who holds it. An executive role makes its holders executives. */
export type CustomRole = {
  id: string; name: string; color: string | null; is_executive: boolean; position: number;
  permissions: Partial<Record<PageId, Access>>; members: string[];
};
export type RoleDraft = { id?: string | null; name: string; color: string | null; is_executive: boolean; position?: number; permissions: Partial<Record<PageId, Access>> };

export interface RolesApi {
  list(): Promise<CustomRole[]>;
  /** Creates (no id) or changes a role; returns its id. */
  save(role: RoleDraft): Promise<string>;
  remove(id: string): Promise<void>;
  /** Gives the role to someone on the team (on) or takes it away. */
  setMember(roleId: string, userId: string, on: boolean): Promise<void>;
}

export interface AccessApi {
  /** Everyone on the Reavers team with a BuhurtOS account. Treasury only. */
  people(): Promise<AccessPerson[]>;
  /** Every override that has been set. */
  rows(): Promise<PageAccessRow[]>;
  /** Sets one person's access to one page; null puts it back to what their role gives. */
  set(userId: string, page: PageId, access: Access | null): Promise<void>;
  roles: RolesApi;
}

function check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.data;
}

function liveRoles(sb: () => SupabaseClient): RolesApi {
  let team: Promise<string> | null = null;
  const teamId = () => (team ??= (async () => check(await sb().rpc("reavers_app_team_id")) as string)());
  return {
    async list() { return (check(await sb().rpc("list_team_custom_roles", { p_team: await teamId() })) || []) as CustomRole[]; },
    async save(r) {
      return check(await sb().rpc("save_team_custom_role", {
        p_team: await teamId(), p_role: r.id ?? null, p_name: r.name, p_color: r.color, p_is_executive: r.is_executive,
        p_permissions: r.permissions, p_position: r.position ?? 0
      })) as string;
    },
    async remove(id) { check(await sb().rpc("delete_team_custom_role", { p_role: id })); },
    async setMember(roleId, userId, on) { check(await sb().rpc("set_team_custom_role_member", { p_role: roleId, p_user: userId, p_member: on })); }
  };
}

export function liveAccess(sb: () => SupabaseClient): AccessApi {
  const table = () => sb().from("reavers_app_page_access");
  return {
    roles: liveRoles(sb),
    async people() { return (check(await sb().rpc("reavers_app_access_people")) || []) as AccessPerson[]; },
    async rows() { return (check(await table().select("user_id,page,access,set_at").limit(5000)) || []) as PageAccessRow[]; },
    async set(userId, page, access) {
      if (access === null) check(await table().delete().eq("user_id", userId).eq("page", page));
      else check(await table().upsert({ user_id: userId, page, access, set_at: new Date().toISOString() }, { onConflict: "user_id,page" }));
    }
  };
}

const DEMO_KEY = "reavers-app-access-demo-v1";
const DEMO_PEOPLE: AccessPerson[] = [
  { user_id: "demo-user", name: "Demo Treasurer", role: "finance" },
  { user_id: "demo-captain", name: "Bjorn Halvorsen", role: "officer" },
  { user_id: "demo-secretary", name: "Astrid Lindqvist", role: "exec" },
  { user_id: "demo-quartermaster", name: "Erik Thorsen", role: "exec" },
  { user_id: "demo-member-1", name: "Freya Nilsen", role: "member" },
  { user_id: "demo-member-2", name: "Leif Magnusson", role: "member" },
  { user_id: "demo-member-3", name: "Sigrid Olsen", role: "probation" }
];

export function demoAccess(): AccessApi {
  let rows: PageAccessRow[] = [
    { user_id: "demo-member-1", page: "sponsors", access: "edit" },
    { user_id: "demo-member-1", page: "site", access: "edit" },
    { user_id: "demo-quartermaster", page: "ledger", access: "none" },
    { user_id: "demo-quartermaster", page: "dues", access: "none" }
  ];
  try { const saved = localStorage.getItem(DEMO_KEY); if (saved) rows = JSON.parse(saved); } catch { /* sample data only */ }
  const save = () => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(rows)); } catch { /* ignore */ } };
  let roles: CustomRole[] = [
    { id: "demo-role-armory", name: "Armory Crew", color: "#b8860b", is_executive: false, position: 0, permissions: { gear: "edit" }, members: ["demo-member-2"] }
  ];
  return {
    roles: {
      async list() { return structuredClone(roles); },
      async save(r) {
        if (r.permissions && Object.entries(r.permissions).some(([p, a]) => a === "edit" && ["ledger", "budget", "sales", "dues", "tournaments"].includes(p)))
          throw new Error("money pages can be given view only; editing money stays with the President and Treasurer");
        const clash = roles.find(x => x.id !== r.id && x.name.trim().toLowerCase() === r.name.trim().toLowerCase());
        if (clash) throw new Error("Another role already has that name.");
        if (r.id) { roles = roles.map(x => x.id === r.id ? { ...x, ...r, id: x.id, position: r.position ?? x.position } : x); return r.id; }
        const id = `demo-role-${Date.now()}`;
        roles.push({ id, name: r.name, color: r.color, is_executive: r.is_executive, position: r.position ?? 0, permissions: r.permissions, members: [] });
        return id;
      },
      async remove(id) { roles = roles.filter(x => x.id !== id); },
      async setMember(roleId, userId, on) {
        roles = roles.map(x => x.id !== roleId ? x : { ...x, members: on ? [...new Set([...x.members, userId])] : x.members.filter(m => m !== userId) });
      }
    },
    async people() { return structuredClone(DEMO_PEOPLE); },
    async rows() { return structuredClone(rows); },
    async set(userId, page, access) {
      rows = rows.filter(r => !(r.user_id === userId && r.page === page));
      if (access !== null) rows.push({ user_id: userId, page, access, set_at: new Date().toISOString() });
      save();
    }
  };
}
