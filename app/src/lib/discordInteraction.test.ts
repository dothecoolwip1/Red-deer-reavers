import { describe, expect, it } from 'vitest';
import { FRESH_SECONDS, verifyDiscordInteraction } from '../../supabase/functions/_shared/discordInteraction';

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function signer() {
  const keys = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const publicKey = hex(await crypto.subtle.exportKey('raw', keys.publicKey));
  const sign = async (timestamp: string, body: string) => hex(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(timestamp + body)));
  return { publicKey, sign };
}
const NOW = Date.parse('2026-12-01T18:00:00Z');
const secs = (ms: number) => String(Math.floor(ms / 1000));
const body = '{"type":5,"data":{"custom_id":"reason_modal:p1"}}';

describe('verifyDiscordInteraction (the attendance bot\'s button and form answers)', () => {
  it('accepts a request Discord signed just now', async () => {
    const s = await signer(); const ts = secs(NOW - 2000);
    expect(await verifyDiscordInteraction({ publicKey: s.publicKey, signature: await s.sign(ts, body), timestamp: ts, body, now: NOW })).toBe(true);
  });
  it('refuses a signed request replayed after the window, so an old answer cannot be sent again', async () => {
    const s = await signer(); const ts = secs(NOW - (FRESH_SECONDS + 60) * 1000);
    expect(await verifyDiscordInteraction({ publicKey: s.publicKey, signature: await s.sign(ts, body), timestamp: ts, body, now: NOW })).toBe(false);
  });
  it('refuses a timestamp far in the future', async () => {
    const s = await signer(); const ts = secs(NOW + (FRESH_SECONDS + 60) * 1000);
    expect(await verifyDiscordInteraction({ publicKey: s.publicKey, signature: await s.sign(ts, body), timestamp: ts, body, now: NOW })).toBe(false);
  });
  it('refuses a changed body, a changed timestamp, a timestamp that is not a number, and a missing key', async () => {
    const s = await signer(); const ts = secs(NOW); const sig = await s.sign(ts, body);
    expect(await verifyDiscordInteraction({ publicKey: s.publicKey, signature: sig, timestamp: ts, body: body.replace('p1', 'p2'), now: NOW })).toBe(false);
    expect(await verifyDiscordInteraction({ publicKey: s.publicKey, signature: sig, timestamp: String(Number(ts) - 1), body, now: NOW })).toBe(false);
    const odd = `${ts}.0`;
    expect(await verifyDiscordInteraction({ publicKey: s.publicKey, signature: await s.sign(odd, body), timestamp: odd, body, now: NOW })).toBe(false);
    expect(await verifyDiscordInteraction({ publicKey: '', signature: sig, timestamp: ts, body, now: NOW })).toBe(false);
  });
});
