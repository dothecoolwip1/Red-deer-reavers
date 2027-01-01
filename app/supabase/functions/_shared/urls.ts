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
