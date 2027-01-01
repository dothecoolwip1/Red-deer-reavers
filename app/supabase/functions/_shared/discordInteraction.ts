// Checking that a request to a Discord interactions endpoint (the attendance bot's button and form answers) really comes from Discord, and
// is recent. Web Crypto only, no Deno APIs, tested with vitest (discordInteraction.test.ts).
//
// Discord signs timestamp + body with Ed25519 (headers X-Signature-Ed25519 and X-Signature-Timestamp, in Unix seconds). The signature alone
// never expires, so anyone who saw one signed request could send it again later. Discord does not set a window (its own discord-interactions
// library checks only the signature); we refuse timestamps more than FRESH_SECONDS away from our clock, either way, as webhook senders such
// as Stripe and Svix do. Discord calls straight away, so 5 minutes only has to cover clock drift.

export const FRESH_SECONDS = 300;

const hex = (s: string) => new Uint8Array((s.match(/.{1,2}/g) ?? []).map(b => parseInt(b, 16)));

export async function verifyDiscordInteraction(r: { publicKey: string; signature: string; timestamp: string; body: string; now: number }): Promise<boolean> {
  if (!r.publicKey || !r.signature || !/^\d{1,12}$/.test(r.timestamp)) return false;
  if (Math.abs(r.now / 1000 - Number(r.timestamp)) > FRESH_SECONDS) return false;
  try {
    const key = await crypto.subtle.importKey('raw', hex(r.publicKey), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, hex(r.signature), new TextEncoder().encode(r.timestamp + r.body));
  } catch {
    return false;
  }
}
