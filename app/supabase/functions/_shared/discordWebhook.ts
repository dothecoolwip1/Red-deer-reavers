// Posting a note to a Discord channel webhook (the attendance bot's leadership channel). Plain fetch, no Deno APIs, tested with vitest.
//
// It never throws: the note is a side message. The bot posts it after the real work (a DM sent, a member's answer saved), so a Discord
// hiccup here must not turn that work into an error: the captain would press again and DM the member twice, or the member would see
// "interaction failed" after their answer was saved. The webhook address is a key (it is in the path), so it is never in a result or a log.

export type WebhookResult = { ok: boolean; status?: number; error?: string };

export async function postToWebhook(url: string, content: string, fetchImpl: typeof fetch = fetch): Promise<WebhookResult> {
  if (!url) return { ok: false, error: 'no webhook set' };
  try {
    const res = await fetchImpl(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: content.slice(0, 1990), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(10_000)
    });
    if (res.ok) { await res.body?.cancel().catch(() => undefined); return { ok: true, status: res.status }; }
    return { ok: false, status: res.status, error: (await res.text().catch(() => '')).slice(0, 200) };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e).replace(/\bhttps?:\/\/([^/\s)?#]+)[^\s)]*/gi, '$1').slice(0, 200) };
  }
}
