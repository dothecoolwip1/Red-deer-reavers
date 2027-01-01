import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sameSecret } from '../../supabase/functions/_shared/secrets';

describe('sameSecret (the schedule secret and other shared secrets)', () => {
  it('accepts only the exact secret', () => {
    expect(sameSecret('s3cret-value', 's3cret-value')).toBe(true);
    for (const bad of ['s3cret-valuE', 's3cret-valu', 's3cret-value-', '', ' s3cret-value'])
      expect(sameSecret(bad, 's3cret-value'), bad).toBe(false);
  });
  it('refuses everything when no secret is set, and a missing header', () => {
    expect(sameSecret('', '')).toBe(false);
    expect(sameSecret(null, 's3cret-value')).toBe(false);
    expect(sameSecret(undefined, '')).toBe(false);
  });
  it('compares the bytes, so letters outside ASCII are not confused', () => {
    expect(sameSecret('caf\u00e9', 'caf\u00e9')).toBe(true);
    expect(sameSecret('cafe\u0301', 'caf\u00e9')).toBe(false);
  });
});

describe('the functions that take the schedule secret', () => {
  // A plain === / !== on a secret stops at the first wrong letter, so its timing says how much of a guess was right.
  for (const fn of ['reavers-social', 'reavers-attendance-bot', 'reavers-reminders']) {
    it(`${fn} checks x-reavers-cron with sameSecret, never with !== or ===`, () => {
      const src = readFileSync(new URL(`../../supabase/functions/${fn}/index.ts`, import.meta.url), 'utf8');
      expect(src).toContain('sameSecret(');
      expect(src).not.toMatch(/get\("x-reavers-cron"\)\s*[!=]==\s*secret/);
    });
  }
});
