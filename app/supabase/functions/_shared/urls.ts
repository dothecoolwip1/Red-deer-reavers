// Address checks for the Reavers functions. Plain code, no Deno APIs, tested with vitest (urls.test.ts).

const parse = (u: string): URL | null => { try { return new URL(u); } catch { return null; } };

/**
 * Where to send an editor back to after a platform sign-in: the address the app asked for if it is on the app (APP_URL's origin), the
 * Reavers site or app, or a local copy while developing; otherwise the app's Social page. Origins are compared whole: a prefix test let
 * "https://app.reddeerreavers.com.evil.example/" or "https://app.reddeerreavers.com@evil.example/" through when APP_URL had no trailing slash.
 */
export function safeReturn(u: unknown, appUrl: string): string {
  const fallback = `${appUrl}#/social`;
  const url = typeof u === 'string' ? parse(u) : null;
  if (!url || url.username || url.password) return fallback;
  const ok = url.origin === parse(appUrl)?.origin
    || (url.protocol === 'https:' && (url.hostname === 'reddeerreavers.com' || url.hostname === 'app.reddeerreavers.com'))
    || (url.protocol === 'http:' && url.hostname === 'localhost');
  return ok ? (u as string) : fallback;
}

/**
 * IPv4 blocks a fetched address may never point at: this host, private networks (incl. the Docker bridges 172.16.0.0/12 the home server's
 * functions run on), Tailscale's 100.64.0.0/10, link-local (cloud metadata) and the other reserved ranges. [first octet, second from, second to].
 * The same list as send-push's endpointAllowed (send-push/webpush.ts).
 */
const PRIVATE_V4: [number, number, number][] = [
  [0, 0, 255], [10, 0, 255], [127, 0, 255], [100, 64, 127], [169, 254, 254], [172, 16, 31], [192, 168, 168], [192, 0, 0], [198, 18, 19]
];
const privateV4 = (host: string): boolean => {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a >= 224 || PRIVATE_V4.some(([x, lo, hi]) => a === x && b >= lo && b <= hi);
};

/**
 * Only a public HTTPS address: for addresses an editor typed or saved that a function then fetches itself (a Bluesky server, a post's photo or
 * video). Refuses http, user names, localhost, IPv6 literals, private and reserved IPv4 and bare names such as Docker service names ("kong").
 * It checks the address as written, not what its name resolves to; editors are trusted people, this stops the obvious inside addresses.
 */
export function publicHttpsUrl(u: string): boolean {
  const url = parse(u);
  if (!url) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return url.protocol === 'https:' && !url.username && !url.password && !host.startsWith('[') && host !== 'localhost' && !host.endsWith('.localhost')
    && !privateV4(host) && host.includes('.');
}
