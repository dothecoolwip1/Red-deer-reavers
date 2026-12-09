import { useState } from "react";
import type { AccessPerson, CustomRole, RoleDraft } from "../data/access";
import { PAGES, accessLabel, roleChoicesFor, type Access, type PageId } from "../lib/pages";
import { Empty, Modal, Pill, useAction, useStore } from "../ui";

const GROUPS = [...new Set(PAGES.map(p => p.group))];

/** Roles the executives name themselves, like Discord roles: a name, a colour, what each page allows, and who holds it.
 * The database (BuhurtOS team roles) decides who may do this and keeps every role inside this team. */
export function RolesPanel({ roles, people, reload }: { roles: CustomRole[]; people: AccessPerson[]; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<CustomRole | "new" | null>(null);
  const name = (u: string) => people.find(p => p.user_id === u)?.name || "Someone no longer on the team";
  return (
    <section className="card access-pages" aria-label="Team roles">
      <div className="toolbar">
        <h2>Roles</h2>
        <button className="primary" onClick={() => setEditing("new")}>New role</button>
      </div>
      <p className="muted small">
        Name a role, choose what it opens on each page, then give it to people on the team. Someone with several roles gets the
        most any of them allows. Roles can show the money pages but never edit them; that stays with the President and Treasurer.
        An executive role makes its holders executives (for teams with more than three executives).
      </p>
      {roles.length === 0 ? <Empty>No roles yet. Try one like "Armory Crew" or "Social Media".</Empty> : (
        <ul className="role-list">
          {roles.map(r => {
            const pages = PAGES.filter(p => r.permissions[p.id] && r.permissions[p.id] !== "none");
            return (
              <li key={r.id} className="role-item">
                <button className="link role-open" onClick={() => setEditing(r)}>
                  <span className="role-swatch" style={{ background: r.color || "var(--line)" }} aria-hidden="true" />
                  <strong>{r.name}</strong>
                  {r.is_executive && <Pill tone="done">Executive</Pill>}
                </button>
                <small className="block muted">
                  {pages.length ? pages.map(p => `${p.label}: ${accessLabel(r.permissions[p.id]!, p).toLowerCase()}`).join(" · ") : "No pages yet"}
                </small>
                <small className="block">{r.members.length ? r.members.map(name).join(", ") : <span className="muted">Nobody has it yet</span>}</small>
              </li>);
          })}
        </ul>)}
      {editing && <RoleEditor role={editing === "new" ? null : editing} people={people} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />}
    </section>
  );
}

function RoleEditor({ role, people, onClose, onSaved }: { role: CustomRole | null; people: AccessPerson[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const store = useStore();
  const run = useAction();
  const [name, setName] = useState(role?.name || "");
  const [color, setColor] = useState(role?.color || "#8b1e1e");
  const [exec, setExec] = useState(role?.is_executive || false);
  const [perms, setPerms] = useState<Partial<Record<PageId, Access>>>(role?.permissions || {});
  const [members, setMembers] = useState<Set<string>>(new Set(role?.members || []));
  const [q, setQ] = useState("");

  async function save() {
    const permissions = Object.fromEntries(Object.entries(perms).filter(([, a]) => a && a !== "none")) as RoleDraft["permissions"];
    const ok = await run(async () => {
      const id = await store.access.roles.save({ id: role?.id ?? null, name: name.trim(), color, is_executive: exec, position: role?.position ?? 0, permissions });
      const before = new Set(role?.members || []);
      for (const u of members) if (!before.has(u)) await store.access.roles.setMember(id, u, true);
      for (const u of before) if (!members.has(u)) await store.access.roles.setMember(id, u, false);
    }, `Role saved: ${name.trim()}`);
    if (ok) await onSaved();
  }
  async function remove() {
    if (!role || !window.confirm(`Delete the role "${role.name}"? Everyone who has it loses what it gave them.`)) return;
    const ok = await run(() => store.access.roles.remove(role.id), `Role deleted: ${role.name}`);
    if (ok) await onSaved();
  }
  const shown = people.filter(p => !q || p.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <Modal title={role ? `Role: ${role.name}` : "New role"} onClose={onClose}>
      <form className="role-editor" onSubmit={e => { e.preventDefault(); void save(); }}>
        <label>Name <input required maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="Armory Crew" /></label>
        <label className="inline">Colour <input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
        <label className="inline"><input type="checkbox" checked={exec} onChange={e => setExec(e.target.checked)} /> Executive role
          <small className="block muted">Holders count as executives: they view the money pages and use the other staff pages. Only the President, Secretary and Treasurer make and hand out roles.</small>
        </label>
        <h3>What it opens</h3>
        {GROUPS.map(g => (
          <div key={g} className="access-group">
            <h4>{g}</h4>
            {PAGES.filter(p => p.group === g).map(info => {
              const current = perms[info.id] || "none";
              return (
                <div key={info.id} className="access-row">
                  <span>{info.label}</span>
                  <div className="segmented" role="radiogroup" aria-label={`${info.label}: what this role gives`}>
                    {roleChoicesFor(info).map(a => (
                      <button type="button" key={a} role="radio" aria-checked={current === a} className={current === a ? "on" : ""}
                        onClick={() => setPerms(p => ({ ...p, [info.id]: a }))}>{a === "none" ? "Nothing" : accessLabel(a, info)}</button>))}
                  </div>
                </div>);
            })}
          </div>))}
        <h3>Who has it</h3>
        <input type="search" placeholder="Find a person" value={q} onChange={e => setQ(e.target.value)} aria-label="Find a person" />
        <ul className="role-members">
          {shown.map(p => (
            <li key={p.user_id}>
              <label className="inline">
                <input type="checkbox" checked={members.has(p.user_id)}
                  onChange={e => setMembers(m => { const n = new Set(m); if (e.target.checked) n.add(p.user_id); else n.delete(p.user_id); return n; })} />
                {p.name}
              </label>
            </li>))}
          {shown.length === 0 && <li className="muted">No one matches.</li>}
        </ul>
        <div className="toolbar">
          <button type="submit" className="primary" disabled={!name.trim()}>Save role</button>
          {role && <button type="button" className="danger" onClick={() => void remove()}>Delete role</button>}
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
