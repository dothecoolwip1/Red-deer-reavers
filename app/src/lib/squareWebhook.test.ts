import { describe, expect, it } from 'vitest';
import type { SquareOrder, SquarePayment } from '../../supabase/functions/_shared/square';
import { recordPayment, recordRefund, type Db } from '../../supabase/functions/_shared/squareWebhook';

type Row = Record<string, unknown>;
/** Just enough of supabase-js for the webhook: select/update/upsert with eq, limit and maybeSingle, over in-memory tables. */
function fakeDb(unique: Record<string, string[]>, defaults: Record<string, Row> = {}) {
  const tables: Record<string, Row[]> = {};
  const failNext: Record<string, string> = {};   // "table:op" -> error message, used once
  const rows = (t: string) => (tables[t] ??= []);
  const db: Db = {
    from(table: string) {
      let op: 'select' | 'update' | 'upsert' = 'select', patch: Row = {}, payload: Row[] = [], ignore = false, conflict = '';
      const filters: [string, unknown][] = []; let single = false; let lim = Infinity;
      const run = () => {
        const key = `${table}:${op}`;
        if (failNext[key]) { const message = failNext[key]; delete failNext[key]; return { data: null, error: { message } }; }
        const match = (r: Row) => filters.every(([c, v]) => r[c] === v);
        if (op === 'select') { const found = rows(table).filter(match).slice(0, lim); return { data: single ? found[0] ?? null : found, error: null }; }
        if (op === 'update') { const hit = rows(table).filter(match); for (const r of hit) Object.assign(r, patch); return { data: hit.map(r => ({ ...r })), error: null }; }
        const cols = (conflict || unique[table]?.join(',') || 'id').split(',');
        for (const p of payload) {
          const hit = rows(table).find(r => cols.every(c => r[c] === p[c]));
          if (hit) { if (!ignore) Object.assign(hit, p); } else rows(table).push({ id: `${table}-${rows(table).length + 1}`, ...defaults[table], ...p });
        }
        return { data: null, error: null };
      };
      const q = {
        select() { return q; },
        update(p: Row) { op = 'update'; patch = p; return q; },
        upsert(p: Row | Row[], o?: { onConflict?: string; ignoreDuplicates?: boolean }) { op = 'upsert'; payload = Array.isArray(p) ? p : [p]; ignore = Boolean(o?.ignoreDuplicates); conflict = o?.onConflict ?? ''; return q; },
        eq(c: string, v: unknown) { filters.push([c, v]); return q; },
        limit(n: number) { lim = n; return q; },
        maybeSingle() { single = true; return q; },
        // oxlint-disable-next-line unicorn/no-thenable -- supabase-js query builders are awaited, so the fake is too
        then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) { return Promise.resolve(run()).then(ok, bad); }
      };
      return q;
    }
  };
  return { db, tables: rows, failNext };
}

const order: SquareOrder = {
  id: 'ord1', metadata: { reavers_kind: 'dues', buyer_name: 'Pat Fighter', dues_month: '2026-12', user_id: '11111111-2222-3333-4444-555555555555' },
  line_items: [{ name: 'Monthly dues (December 2026)', quantity: '1', total_money: { amount: 3000, currency: 'CAD' }, metadata: { reavers_kind: 'dues' } }]
};
const payment: SquarePayment = {
  id: 'pay1', status: 'COMPLETED', created_at: '2026-12-02T10:00:00Z', order_id: 'ord1', total_money: { amount: 3000, currency: 'CAD' },
  processing_fee: [{ amount_money: { amount: 90 } }], receipt_url: 'https://squareup.com/receipt/preview/pay1'
};
const setup = () => {
  const f = fakeDb({ reavers_app_transactions: ['external_id'], reavers_app_square_payments: ['square_payment_id'], reavers_app_dues: ['member_key', 'month'] },
    { reavers_app_square_payments: { refunded_cents: 0, refunds: {} } });   // the column defaults
  return { ...f, deps: { db: f.db, readOrder: async () => order } };
};
const income = (t: (n: string) => Row[]) => t('reavers_app_transactions').filter(r => String(r.external_id).endsWith('-dues'));

describe('recordPayment', () => {
  it('files a completed payment: the payment, its ledger lines and the dues month', async () => {
    const { deps, tables } = setup();
    expect((await recordPayment(deps, payment)).status).toBe(200);
    expect(tables('reavers_app_square_payments')).toHaveLength(1);
    expect(tables('reavers_app_transactions').map(r => r.external_id).sort()).toEqual(['square-pay1-dues', 'square-pay1-fee']);
    expect(tables('reavers_app_dues')).toMatchObject([{ month: '2026-12-01', square_payment_id: 'pay1', amount_cents: 3000 }]);
  });

  it('books the income when Square retries after the ledger write failed', async () => {
    const { deps, tables, failNext } = setup();
    failNext['reavers_app_transactions:upsert'] = 'connection reset';
    expect((await recordPayment(deps, payment)).status).toBe(500);   // Square retries a 5xx
    expect((await recordPayment(deps, payment)).status).toBe(200);
    expect(income(tables)).toHaveLength(1);
    expect(income(tables)[0]).toMatchObject({ amount_cents: 3000, category: 'Dues' });
  });

  it('files the dues month when Square retries after the dues write failed', async () => {
    const { deps, tables, failNext } = setup();
    failNext['reavers_app_dues:upsert'] = 'connection reset';
    expect((await recordPayment(deps, payment)).status).toBe(500);
    expect((await recordPayment(deps, payment)).status).toBe(200);
    expect(tables('reavers_app_dues')).toHaveLength(1);
  });

  it('keeps a kind treasury corrected: a later event neither re-books income nor files dues for a payment re-labelled "other"', async () => {
    const { deps, tables } = setup();
    await recordPayment(deps, { ...payment, processing_fee: null });
    tables('reavers_app_square_payments')[0].kind = 'other';
    tables('reavers_app_dues').length = 0;
    expect(await (await recordPayment(deps, payment)).text()).toBe('Updated');
    expect(income(tables)).toHaveLength(1);
    expect(tables('reavers_app_dues')).toHaveLength(0);
    expect(tables('reavers_app_transactions').map(r => r.external_id)).toContain('square-pay1-fee');   // the fee that arrived later is booked
  });

  it('answers 500 (so Square retries) when the order cannot be read, and files nothing', async () => {
    const { deps, tables } = setup();
    expect((await recordPayment({ ...deps, readOrder: async () => null }, payment)).status).toBe(500);
    expect(tables('reavers_app_square_payments')).toHaveLength(0);
  });

  it('answers 500 when the late fee cannot be booked, and books it on the retry', async () => {
    const { deps, tables, failNext } = setup();
    await recordPayment(deps, { ...payment, processing_fee: null });
    failNext['reavers_app_transactions:upsert'] = 'connection reset';
    expect((await recordPayment(deps, payment)).status).toBe(500);   // a 200 here would lose the fee for good
    expect((await recordPayment(deps, payment)).status).toBe(200);
    expect(tables('reavers_app_transactions').map(r => r.external_id)).toContain('square-pay1-fee');
  });

  it('answers 500 when it cannot tell whether the payment is already filed', async () => {
    const { deps, tables, failNext } = setup();
    failNext['reavers_app_square_payments:select'] = 'timeout';
    expect((await recordPayment(deps, payment)).status).toBe(500);
    expect(tables('reavers_app_square_payments')).toHaveLength(0);
  });

  it('answers 500 when the item list cannot be read, instead of filing the payment under the wrong kind', async () => {
    const { deps, tables, failNext } = setup();
    failNext['reavers_app_square_items:select'] = 'timeout';
    expect((await recordPayment(deps, payment)).status).toBe(500);
    expect(tables('reavers_app_square_payments')).toHaveLength(0);
  });
});

describe('recordRefund', () => {
  it('adds the refund to the payment and books it once', async () => {
    const { deps, tables } = setup();
    await recordPayment(deps, payment);
    const refund = { id: 'ref1', status: 'COMPLETED', payment_id: 'pay1', amount_money: { amount: 1000 }, created_at: '2026-12-03T10:00:00Z' };
    await recordRefund(deps, refund);
    await recordRefund(deps, refund);
    expect(tables('reavers_app_square_payments')[0]).toMatchObject({ refunded_cents: 1000 });
    expect(tables('reavers_app_transactions').filter(r => r.external_id === 'square-refund-ref1')).toHaveLength(1);
  });

  it('keeps both refunds when Square sends two for one payment at the same time', async () => {
    const { deps, tables } = setup();
    await recordPayment(deps, payment);
    const at = '2026-12-03T10:00:00Z';
    const [a, b] = await Promise.all([
      recordRefund(deps, { id: 'ref1', status: 'COMPLETED', payment_id: 'pay1', amount_money: { amount: 1000 }, created_at: at }),
      recordRefund(deps, { id: 'ref2', status: 'COMPLETED', payment_id: 'pay1', amount_money: { amount: 500 }, created_at: at })
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(tables('reavers_app_square_payments')[0]).toMatchObject({ refunded_cents: 1500, refunds: { ref1: 1000, ref2: 500 } });
  });
});
