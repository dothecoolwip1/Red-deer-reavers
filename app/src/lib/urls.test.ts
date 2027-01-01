import { describe, expect, it } from 'vitest';
import { publicHttpsUrl, safeReturn } from '../../supabase/functions/_shared/urls';

describe('safeReturn (where the social manager sends an editor back after a platform sign-in)', () => {
  const fallback = (app: string) => `${app}#/social`;
  it('keeps the app, the Reavers site and a local copy', () => {
    for (const app of ['https://app.reddeerreavers.com/', 'https://app.reddeerreavers.com'])
      for (const ok of ['https://app.reddeerreavers.com/#/social', 'https://reddeerreavers.com/app/#/social', 'http://localhost:5173/#/social'])
        expect(safeReturn(ok, app), `${ok} with ${app}`).toBe(ok);
    expect(safeReturn('https://reavers.example.org/app/#/social', 'https://reavers.example.org/app/')).toBe('https://reavers.example.org/app/#/social');
  });
  it('sends anything else to the app, even when APP_URL is set without a trailing slash', () => {
    const app = 'https://app.reddeerreavers.com';
    for (const bad of ['https://app.reddeerreavers.com.evil.example/#/social', 'https://app.reddeerreavers.com@evil.example/', 'https://evil.example/',
      'http://app.reddeerreavers.com/', 'javascript:alert(1)', 'http://localhost.evil.example/', '', 42, null])
      expect(safeReturn(bad, app), String(bad)).toBe(fallback(app));
  });
});

describe('publicHttpsUrl (addresses the functions fetch that an editor typed or saved)', () => {
  it('accepts public https addresses', () => {
    for (const ok of ['https://bsky.social', 'https://pds.example.org/xrpc', 'https://abc.supabase.co/storage/v1/object/public/reavers-social-media/a.jpg'])
      expect(publicHttpsUrl(ok), ok).toBe(true);
  });
  it('refuses http, this machine, private and Docker or Tailscale addresses, bare names and user names', () => {
    for (const bad of ['http://bsky.social', 'https://localhost', 'https://x.localhost/', 'https://127.0.0.1/', 'https://10.0.0.5/', 'https://172.18.0.4/',
      'https://192.168.1.10/', 'https://100.101.102.103/', 'https://169.254.169.254/latest/meta-data', 'https://[::1]/', 'https://kong:8000/',
      'https://user:pw@bsky.social/', 'https://0x7f000001/', 'not a url', ''])
      expect(publicHttpsUrl(bad), bad).toBe(false);
  });
});
