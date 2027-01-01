import { describe, expect, it } from 'vitest';
import { exchange, publish, stats, type Config, type Ctx } from '../../supabase/functions/_shared/socialPlatforms';

const cfg: Config = {
  redirectUri: 'https://api-home.example.app/functions/v1/reavers-social', graphVersion: 'v23.0', metaAppId: 'meta-id', metaAppSecret: 'META-APP-SECRET-123',
  instagramAppId: 'ig', instagramAppSecret: 'ig-secret', googleClientId: 'g', googleClientSecret: 'g-secret', tiktokClientKey: 't', tiktokClientSecret: 't-secret',
  xClientId: 'x', xClientSecret: 'x-secret'
};
/** A network failure the way Deno reports one: its message carries the whole address, query string and all. */
const offline: Ctx = {
  fetch: (async (url: string) => { throw new TypeError(`error sending request for url (${url}): client error (Connect): dns error: failed to lookup address`); }) as unknown as typeof fetch,
  wait: async () => {}, now: () => 0
};
const failure = async (p: Promise<unknown>) => { try { await p; } catch (e) { return (e as Error).message; } throw new Error('expected a failure'); };

describe('a platform that cannot be reached', () => {
  it('names the platform and its host, but never repeats the keys that were in the address', async () => {
    const m = await failure(stats(offline, 'facebook', cfg, '123_456', { access_token: 'PAGE-TOKEN-abc' }));
    expect(m).toContain("Couldn't reach Facebook");
    expect(m).toContain('graph.facebook.com');
    expect(m).not.toContain('PAGE-TOKEN-abc');
  });
  it('keeps the app secret out of the sign-in error (it is sent back to the browser in the address)', async () => {
    const m = await failure(exchange(offline, 'facebook', cfg, 'the-code'));
    expect(m).not.toContain('META-APP-SECRET-123');
    expect(m).not.toContain('the-code');
  });
  it('keeps a Discord webhook address (the key is in its path) out of the error', async () => {
    const hook = 'https://discord.com/api/webhooks/123456/SECRET-WEBHOOK-TOKEN';
    const m = await failure(publish(offline, 'discord', cfg, { body: 'Hi', media: [] }, { external_id: '123456', name: 'news' }, { access_token: hook }));
    expect(m).not.toContain('SECRET-WEBHOOK-TOKEN');
    expect(m).toContain('discord.com');
  });
});
