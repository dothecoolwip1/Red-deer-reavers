import { useEffect, useMemo, useState } from "react";
import { SITE_URL } from "../../data/config";
import { isMissingSetup } from "../../data/supabase";
import type { SiteLink } from "../../data/types";
import { ICONS, SECTIONS, STYLES, cleanSiteLink, linkHref, moveRow, nextPosition, ordered, type LinkSection, type LinkStyle } from "../../lib/siteLinks";
import { Empty, Loading, Modal, Page, Pill, errorText, useAction, usePage, useStore, useToast } from "../../ui";

export const LINKS_URL = new URL("links", SITE_URL).href;

/**
 * Website → Links page: the buttons on reddeerreavers.com/links (the page the links QR code opens).
 * Add, edit, hide, delete and reorder them. Changes show on the public page right away (no publish step).
 * Who can change them follows the Site editor's access.
 */
export function LinksPage() {
  const store = useStore();
  const toast = useToast();
  const run = useAction();
  const canEdit = usePage("site") === 2;
  const [rows, setRows] = useState<SiteLink[] | null>(null);
  const [notSetUp, setNotSetUp] = useState(false);
  const [editing, setEditing] = useState<Partial<SiteLink> | null>(null);
  const [previewKey, setPreviewKey] = useState(0);

  async function reload() {
    try { setRows(await store.list("site_links")); setNotSetUp(false); }
    catch (e) { if (isMissingSetup(e)) setNotSetUp(true); else toast(errorText(e), true); setRows([]); }
    setPreviewKey(k => k + 1);
  }
  useEffect(() => { void reload(); }, [store]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => ordered(rows || []), [rows]);

  async function move(link: SiteLink, dir: -1 | 1) {
    const changes = moveRow(list, link.id, dir);
    if (!changes.length) return;
    const ok = await run(async () => { for (const [id, position] of changes) await store.update("site_links", id, { position }); });
    if (ok) await reload();
  }
  async function toggle(link: SiteLink) {
    const ok = await run(() => store.update("site_links", link.id, { visible: !link.visible }), link.visible ? `${link.label} is hidden` : `${link.label} is showing`);
    if (ok) await reload();
  }
  async function remove(link: Partial<SiteLink>) {
    if (!link.id || !confirm(`Delete the "${link.label}" button from the links page?`)) return false;
    try { await store.remove("site_links", link.id); toast("Deleted"); await reload(); return true; }
    catch (e) { toast(errorText(e), true); return false; }
  }

  return (
    <Page title="Links page"
      intro={<>The buttons on <a href={LINKS_URL} target="_blank" rel="noopener noreferrer">reddeerreavers.com/links</a>, the club's own link-in-bio page. The links QR code always opens this page, so change a button here and every printed code stays right. Changes show on the site right away.</>}
      actions={<>
        <a className="button" href={LINKS_URL} target="_blank" rel="noopener noreferrer">Open the page</a>
        {canEdit && !notSetUp && <button className="primary" onClick={() => setEditing({ section: "follow" })}>Add a button</button>}
      </>}>
      {notSetUp && <p className="banner">The links page needs one database update first (<code>20261210010000_reavers_app_site_links.sql</code>). Until then the page shows the links built into the site.</p>}
      {!canEdit && !notSetUp && <p className="banner">You can see these buttons, but changing them needs the Site editor. Ask an admin under Page access.</p>}

      {rows === null ? <Loading /> : !notSetUp && (
        <div className="links-admin">
          <div>
            {SECTIONS.map(section => {
              const inSection = list.filter(l => l.section === section.id);
              return (
                <div className="section" key={section.id}>
                  <div className="section-head">
                    <h2>{section.label} <small className="muted">{section.hint}</small></h2>
                    {canEdit && <button className="ghost" onClick={() => setEditing({ section: section.id })}>Add here</button>}
                  </div>
                  {inSection.length === 0 ? <Empty>No buttons here. {section.id === "top" ? "The page starts straight with the next section." : "This heading is left off the page."}</Empty> : (
                    <ul className="rows card">
                      {inSection.map((link, i) => (
                        <li key={link.id} className={link.visible ? undefined : "dim"}>
                          <div>
                            <strong>{link.label}</strong> {link.style !== "plain" && <Pill tone="soon">{STYLES.find(s => s.id === link.style)?.label}</Pill>} {!link.visible && <Pill>Hidden</Pill>}
                            {link.note && <small className="muted block">{link.note}</small>}
                            <a className="qr-link" href={linkHref(link.url, SITE_URL)} target="_blank" rel="noopener noreferrer">{link.url.replace(/^(https?:\/\/|mailto:)/i, "")}</a>
                          </div>
                          {canEdit && (
                            <div className="row-actions">
                              <button type="button" aria-label={`Move ${link.label} up`} disabled={i === 0} onClick={() => void move(link, -1)}>↑</button>
                              <button type="button" aria-label={`Move ${link.label} down`} disabled={i === inSection.length - 1} onClick={() => void move(link, 1)}>↓</button>
                              <button type="button" onClick={() => void toggle(link)}>{link.visible ? "Hide" : "Show"}</button>
                              <button type="button" className="ghost" onClick={() => setEditing(link)}>Edit</button>
                            </div>)}
                        </li>))}
                    </ul>)}
                </div>);
            })}
          </div>
          <aside className="links-preview">
            <div className="section-head"><h2>Preview</h2><button className="ghost" onClick={() => setPreviewKey(k => k + 1)}>Reload</button></div>
            <iframe key={previewKey} src={`${LINKS_URL}?preview=${previewKey}`} title="The links page as visitors see it" loading="lazy" />
            <p className="muted small">The live page. It can take a few seconds after a change to show here.</p>
          </aside>
        </div>)}

      {editing && (
        <Modal title={editing.id ? `Edit ${editing.label}` : "Add a button"} onClose={() => setEditing(null)}>
          <LinkForm initial={editing} position={nextPosition(list, (editing.section || "follow") as LinkSection)}
            onSaved={async () => { setEditing(null); await reload(); }}
            onDelete={editing.id ? async () => { if (await remove(editing)) setEditing(null); } : undefined} />
        </Modal>)}
    </Page>
  );
}

function LinkForm({ initial, position, onSaved, onDelete }: { initial: Partial<SiteLink>; position: number; onSaved: () => Promise<void>; onDelete?: () => void }) {
  const store = useStore();
  const toast = useToast();
  const [label, setLabel] = useState(initial.label || "");
  const [note, setNote] = useState(initial.note || "");
  const [link, setLink] = useState(initial.url || "");
  const [section, setSection] = useState<LinkSection>(initial.section || "follow");
  const [icon, setIcon] = useState(initial.icon || "link");
  const [style, setStyle] = useState<LinkStyle>(initial.style || "plain");
  const [visible, setVisible] = useState(initial.visible ?? true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) { setError("Give the button a name."); return; }
    const cleaned = cleanSiteLink(link);
    if ("error" in cleaned) { setError(cleaned.error); return; }
    const row: Partial<SiteLink> = {
      label: label.trim().slice(0, 60), note: note.trim().slice(0, 120) || null, url: cleaned.url, section, icon, style, visible
    };
    // A button moved to another section goes to the end of it.
    if (!initial.id || initial.section !== section) row.position = position;
    setError("");
    setBusy(true);
    try {
      if (initial.id) await store.update("site_links", initial.id, row);
      else await store.insert("site_links", row);
      toast("Saved. It's on the links page now.");
      await onSaved();
    } catch (err) { setError(errorText(err)); }
    setBusy(false);
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="grid">
        <label className="wide"><span>Button name<b aria-hidden> *</b></span>
          <input type="text" maxLength={60} placeholder="e.g. Instagram" value={label} onChange={e => setLabel(e.target.value)} required />
        </label>
        <label className="wide"><span>Small line under it</span>
          <input type="text" maxLength={120} placeholder="e.g. @reddeerreavers" value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <label className="wide"><span>Where it goes<b aria-hidden> *</b></span>
          <input type="text" inputMode="url" autoComplete="off" placeholder="https://…, an email address, or events.html" value={link} onChange={e => setLink(e.target.value)} required />
          <small>A web link, an email address, or a page on our site like <code>events.html</code>.</small>
        </label>
        <label><span>Section</span>
          <select value={section} onChange={e => setSection(e.target.value as LinkSection)}>
            {SECTIONS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label><span>Icon</span>
          <select value={icon} onChange={e => setIcon(e.target.value)}>
            {ICONS.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
        </label>
        <label><span>Colour</span>
          <select value={style} onChange={e => setStyle(e.target.value as LinkStyle)}>
            {STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} /> Show on the page</label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <button type="button" className="danger" onClick={onDelete}>Delete</button>}
        <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}
