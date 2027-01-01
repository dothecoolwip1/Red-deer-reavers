import { describe, expect, it } from 'vitest';
import { postToWebhook } from '../../supabase/functions/_shared/discordWebhook';

const HOOK = 'https://discord.com/api/webhooks/123456/SECRET-WEBHOOK-TOKEN';

describe('postToWebhook (the attendance bot\'s leadership channel)', () => {
  it('posts the message with mentions switched off, cut to Discord\'s limit', async () => {
    let seen: { url: string; body: { content: string; allowed_mentions: unknown } } | null = null;
    const f = (async (url: string, init: RequestInit) => { seen = { url, body: JSON.parse(String(init.body)) }; return new Response(null, { status: 204 }); }) as unknown as typeof fetch;
    expect(await postToWebhook(HOOK, 'x'.repeat(2500), f)).toEqual({ ok: true, status: 204 });
    expect(seen!.url).toBe(HOOK);
    expect(seen!.body.content).toHaveLength(1990);
    expect(seen!.body.allowed_mentions).toEqual({ parse: [] });
  });
  it('never throws when Discord cannot be reached, and never repeats the webhook key', async () => {
    const down = (async (url: string) => { throw new TypeError(`error sending request for url (${url}): connection reset`); }) as unknown as typeof fetch;
    const r = await postToWebhook(HOOK, 'hi', down);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('SECRET-WEBHOOK-TOKEN');
  });
  it('reports a refusal without throwing', async () => {
    const no = (async () => new Response('{"message":"Unknown Webhook"}', { status: 404 })) as unknown as typeof fetch;
    expect(await postToWebhook(HOOK, 'hi', no)).toMatchObject({ ok: false, status: 404 });
  });
  it('does nothing without an address', async () => {
    expect(await postToWebhook('', 'hi')).toEqual({ ok: false, error: 'no webhook set' });
  });
});
