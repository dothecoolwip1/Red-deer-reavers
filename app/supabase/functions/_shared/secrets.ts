// Comparing a secret a caller sent (a header) with the one the server holds. Plain code, no Deno APIs, tested with vitest (secrets.test.ts).
//
// A plain === or !== stops at the first letter that differs, so how long it takes says how much of a guess was right. sameSecret always
// walks the whole of the server's secret, whatever was sent, so the time depends only on the secret's length. No secret set means no entry.

const bytes = (s: string) => new TextEncoder().encode(s);

export function sameSecret(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected || typeof given !== 'string') return false;
  const a = bytes(given), b = bytes(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}
