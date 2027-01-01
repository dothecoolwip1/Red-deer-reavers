import { describe, expect, it } from 'vitest';
import { connectWithForm, exchange, PlatformError, publish, stats, type Config, type Ctx } from '../../supabase/functions/_shared/socialPlatforms';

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

describe('addresses an editor typed or saved are only fetched on public https hosts', () => {
  const watching = () => {
    const seen: string[] = [];
    const ctx: Ctx = { fetch: (async (url: string) => { seen.push(String(url)); return new Response('{}', { status: 500 }); }) as unknown as typeof fetch, wait: async () => {}, now: () => 0 };
    return { ctx, seen };
  };
  it('a Bluesky server address pointing inside the server is refused before anything is sent', async () => {
    const { ctx, seen } = watching();
    const m = await failure(connectWithForm(ctx, 'bluesky', { handle: 'reavers.bsky.social', password: 'app-pass', service: 'https://172.18.0.1:8000' }));
    expect(m).toMatch(/Bluesky server address/);
    expect(seen).toEqual([]);
  });
  it('a saved Bluesky account with an inside address is refused when posting', async () => {
    const { ctx, seen } = watching();
    await failure(publish(ctx, 'bluesky', cfg, { body: 'Hi', media: [] }, { external_id: 'did:plc:1', name: 'Reavers' }, { access_token: 'app-pass', extra: { identifier: 'r', service: 'https://localhost' } }));
    expect(seen).toEqual([]);
  });
  it('a photo whose address points inside the server is not fetched', async () => {
    const { ctx, seen } = watching();
    const img = { url: 'http://kong:8000/storage/v1/object/public/x.jpg', path: 'x.jpg', kind: 'image' as const, mime: 'image/jpeg', size: 10, name: 'x.jpg' };
    const m = await failure(publish(ctx, 'x', cfg, { body: 'Hi', media: [img] }, { external_id: '1', name: 'Reavers' }, { access_token: 'tok' }));
    expect(m).toMatch(/file/i);
    expect(seen).toEqual([]);
  });
  it('a video whose address points inside the server is not fetched for YouTube', async () => {
    const seen: string[] = [];
    const ctx: Ctx = { fetch: (async (url: string) => { seen.push(String(url)); return new Response(null, { status: 200, headers: { Location: 'https://www.googleapis.com/upload/x' } }); }) as unknown as typeof fetch, wait: async () => {}, now: () => 0 };
    const vid = { url: 'https://10.0.0.5/v.mp4', path: 'v.mp4', kind: 'video' as const, mime: 'video/mp4', size: 10, name: 'v.mp4' };
    await failure(publish(ctx, 'youtube', cfg, { body: 'Hi', media: [vid] }, { external_id: 'c', name: 'Reavers' }, { access_token: 'tok' }));
    expect(seen).not.toContain('https://10.0.0.5/v.mp4');
  });
});

describe('a network error outside the platform calls (uploads, reading the file)', () => {
  it('comes back as a PlatformError without the signed upload address', async () => {
    const UPLOAD = 'https://open-upload.tiktokapis.com/video/?upload_id=1&upload_token=SECRET-UPLOAD-TOKEN';
    const ctx: Ctx = {
      fetch: (async (url: string, init: RequestInit = {}) => {
        const u = String(url);
        if (u.includes('/creator_info/')) return new Response(JSON.stringify({ data: { privacy_level_options: ['SELF_ONLY'] } }));
        if (u.startsWith('https://abc.supabase.co/')) return new Response(new Uint8Array(10));
        if (u.includes('/video/init/')) return new Response(JSON.stringify({ data: { publish_id: 'p1', upload_url: UPLOAD } }));
        if (init.method === 'PUT') throw new TypeError(`error sending request for url (${u}): connection reset`);
        return new Response('{}', { status: 500 });
      }) as unknown as typeof fetch,
      wait: async () => {}, now: () => 0
    };
    const vid = { url: 'https://abc.supabase.co/storage/v1/object/public/reavers-social-media/v.mp4', path: 'v.mp4', kind: 'video' as const, mime: 'video/mp4', size: 10, name: 'v.mp4' };
    let err: unknown;
    try { await publish(ctx, 'tiktok', cfg, { body: 'Hi', media: [vid] }, { external_id: 't', name: 'Reavers' }, { access_token: 'tok' }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(PlatformError);
    expect((err as Error).message).not.toContain('SECRET-UPLOAD-TOKEN');
    expect((err as Error).message).toContain('open-upload.tiktokapis.com');
  });
});
