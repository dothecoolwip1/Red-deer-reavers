// The links page (reddeerreavers.com/links): what each button may hold, kept in step with migration
// 20261210010000_reavers_app_site_links.sql and the drawing script in scripts/pages/links.page.mjs.

export type LinkSection = "top" | "follow" | "contact";
export type LinkStyle = "plain" | "ember" | "gilt";

export const SECTIONS: { id: LinkSection; label: string; hint: string }[] = [
  { id: "top", label: "Top buttons", hint: "The big buttons right under the crest." },
  { id: "follow", label: "Follow the Reavers", hint: "Social channels. Their icons also show in the round row under the club name." },
  { id: "contact", label: "Get in touch", hint: "Email, website and anything else at the bottom." }
];

export const STYLES: { id: LinkStyle; label: string }[] = [
  { id: "plain", label: "Dark iron" },
  { id: "ember", label: "Orange (like Join)" },
  { id: "gilt", label: "Gold (like Donate)" }
];

/** Icons from the site's icon sprite (assets/icons.svg) a button can use. */
export const ICONS: { id: string; label: string }[] = [
  { id: "instagram", label: "Instagram" }, { id: "facebook", label: "Facebook" }, { id: "tiktok", label: "TikTok" },
  { id: "youtube", label: "YouTube" }, { id: "discord", label: "Discord" }, { id: "swords", label: "Swords" },
  { id: "banner", label: "Banner" }, { id: "heart", label: "Heart" }, { id: "horn", label: "Horn" }, { id: "shield", label: "Shield" },
  { id: "coin", label: "Coin" }, { id: "quill", label: "Quill (email)" }, { id: "keep", label: "Castle (website)" },
  { id: "link", label: "Link" }, { id: "pin", label: "Map pin" }, { id: "clock", label: "Clock" }, { id: "medal", label: "Medal" },
  { id: "scroll", label: "Scroll" }, { id: "helm", label: "Helm" }, { id: "flame", label: "Flame" }, { id: "frame", label: "Photo frame" }
];

/** Social icons get their own colour on the page and a spot in the round icon row. */
export const SOCIAL_ICONS = ["instagram", "facebook", "tiktok", "youtube", "discord"];

/**
 * Tidies what someone typed into a link the page accepts: a web link, an email address, or a page on the club site.
 * "instagram.com/x" → "https://instagram.com/x", "info@reddeerreavers.com" → "mailto:info@reddeerreavers.com",
 * "events.html" stays as it is.
 */
export function cleanSiteLink(input: string): { url: string } | { error: string } {
  const text = input.trim();
  if (!text) return { error: "Enter where the button goes." };
  if (/\s/.test(text)) return { error: "A link can't have spaces in it." };
  if (text.length > 2000) return { error: "That link is too long." };
  if (/^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/.test(text)) return { url: text };
  const mail = text.replace(/^mailto:/i, "");
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(mail)) return { url: `mailto:${mail}` };
  let full = text;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(full)) full = `https://${full.replace(/^\/+/, "")}`;
  let parsed: URL;
  try { parsed = new URL(full); } catch { return { error: "That doesn't look like a web address." }; }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { error: "Use a web link (https://…), an email address, or a site page like events.html." };
  if (!parsed.hostname.includes(".")) return { error: "That doesn't look like a web address." };
  return { url: full };
}

/** Where a saved link really goes, for "open" buttons in the app. */
export const linkHref = (url: string, site: string) => (/^(https?:|mailto:)/i.test(url) ? url : new URL(url, site).href);

/** Rows in page order: section by section, then by position. */
export function ordered<T extends { section: LinkSection; position: number }>(rows: T[]): T[] {
  const rank = (s: LinkSection) => SECTIONS.findIndex(x => x.id === s);
  return [...rows].sort((a, b) => rank(a.section) - rank(b.section) || a.position - b.position);
}

/**
 * Moving one row up or down inside its section: the position changes to save, as [id, position] pairs.
 * Renumbers the whole section 1..n so gaps or ties left by deletes never stop a move.
 */
export function moveRow<T extends { id: string; section: LinkSection; position: number }>(rows: T[], id: string, dir: -1 | 1): [string, number][] {
  const row = rows.find(r => r.id === id);
  if (!row) return [];
  const list = ordered(rows.filter(r => r.section === row.section));
  const i = list.findIndex(r => r.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return [];
  [list[i], list[j]] = [list[j], list[i]];
  return list.map((r, k) => [r.id, k + 1] as [string, number]).filter(([rid, pos]) => rows.find(r => r.id === rid)!.position !== pos);
}

/** The next free position at the end of a section. */
export const nextPosition = (rows: { section: LinkSection; position: number }[], section: LinkSection) =>
  rows.filter(r => r.section === section).reduce((m, r) => Math.max(m, r.position), 0) + 1;
