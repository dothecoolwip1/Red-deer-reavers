/**
 * Map coordinates for a practice venue, kept inside the venue text so no database change is needed:
 *   "Tuff Steam & Vac - Red Deer AB (map: 52.26812, -113.81123)"
 * The app, the public site (team-data.js) and the Discord reminders strip the "(map: …)" part before showing the venue,
 * and use the coordinates for the Directions / Map links when they are there.
 */
export type Coords = { lat: number; lng: number };

const TAG = /\s*\(map:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)\s*$/i;
const ok = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Splits a stored venue into the name to show and its coordinates, if any. */
export function splitVenue(stored: string | null | undefined): { name: string; coords: Coords | null } {
  const text = String(stored || "");
  const m = text.match(TAG);
  if (!m || !ok(Number(m[1]), Number(m[2]))) return { name: text.trim(), coords: null };
  return { name: text.slice(0, m.index).trim(), coords: { lat: Number(m[1]), lng: Number(m[2]) } };
}

/** Joins a venue name and coordinates back into the stored text. */
export function joinVenue(name: string, coords: Coords | null): string {
  const clean = splitVenue(name).name;
  return coords ? `${clean} (map: ${coords.lat}, ${coords.lng})` : clean;
}

/**
 * Reads coordinates someone typed or pasted: "52.2681, -113.8112", "52.2681 -113.8112", or a Google Maps link
 * (…/@52.2681,-113.8112,17z or …?q=52.2681,-113.8112). Returns undefined when the text is empty, null when it can't be read.
 */
export function parseCoords(input: string | null | undefined): Coords | null | undefined {
  const text = String(input || "").trim();
  if (!text) return undefined;
  const m = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) || text.match(/(?<![\d.])(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)(?![\d.])/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return ok(lat, lng) ? { lat, lng } : null;
}

export const coordsText = (c: Coords | null) => (c ? `${c.lat}, ${c.lng}` : "");

/** Google Maps link: the exact pin when there are coordinates, otherwise a search for the venue name. */
export function mapUrl(stored: string | null | undefined): string {
  const { name, coords } = splitVenue(stored);
  const query = coords ? `${coords.lat},${coords.lng}` : name;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
