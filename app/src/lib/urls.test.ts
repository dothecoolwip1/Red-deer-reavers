import { describe, expect, it } from 'vitest';
import { safeReturn } from '../../supabase/functions/_shared/urls';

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
