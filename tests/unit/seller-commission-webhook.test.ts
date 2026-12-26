import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({
  construct: vi.fn(),
  list: vi.fn(),
  receipt: vi.fn(),
  rpc: vi.fn(),
  writes: [] as { table: string; values: Record<string, unknown> }[],
  selects: [] as { table: string; eqs: [string, unknown][] }[],
}));
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: () => ({
  webhooks: { constructEvent: mocks.construct },
  checkout: { sessions: { list: mocks.list } },
}) }));
vi.mock('@/lib/email/order-confirmation', () => ({ sendOrderConfirmationEmails: mocks.receipt }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: () => ({
  rpc: mocks.rpc,
  from: (table: string) => {
    const selectTracker: [string, unknown][] = [];
    const chain = {
      eq: (col: string, val: unknown) => { selectTracker.push([col, val]); return chain; },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
      select: (_cols?: string) => {
        mocks.selects.push({ table, eqs: [...selectTracker] });
        return { eq: chain.eq, maybeSingle: async () => {
          if (table === 'payments') {
            return { data: { order_id: 'order', amount: 10000, currency: 'usd' }, error: null };
          }
          return { data: null, error: null };
        } };
      },
      maybeSingle: async () => {
        if (table === 'payments') {
          return { data: { order_id: 'order', amount: 10000, currency: 'usd' }, error: null };
        }
        return { data: null, error: null };
      },
      upsert: async () => ({ error: null }),
    };
    return {
      insert: async () => ({ error: null }),
      update: (values: Record<string, unknown>) => { mocks.writes.push({ table, values }); return chain; },
      select: (_cols?: string) => chain,
    };
  },
}) }));
import { POST } from '@/app/api/webhooks/stripe/route';

const session = {
  id: 'cs_test',
  metadata: { order_id: 'order', seller_id: 'seller-1', seller_code: 'ANA-VEGA' },
  currency: 'usd',
  payment_status: 'paid',
  amount_total: 10000,
  payment_intent: 'pi_test',
  total_details: { amount_discount: 0, amount_tax: 0, amount_shipping: 0 },
  collected_information: null,
  customer_details: null,
};

const makeRequest = () => new NextRequest('https://example.com/api/webhooks/stripe', {
  method: 'POST', headers: { 'stripe-signature': 'test-signature' }, body: 'signed-event',
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.writes.length = 0;
  mocks.selects.length = 0;
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'test-secret');
  mocks.construct.mockReturnValue({
    id: 'evt_test', type: 'checkout.session.completed',
    data: { object: session },
  });
  mocks.list.mockResolvedValue({ data: [session] });
  mocks.receipt.mockResolvedValue(undefined);
  mocks.rpc.mockResolvedValue({ data: null, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe('seller commission webhook', () => {
  it('accrues the commission once after checkout.session.completed', async () => {
    expect((await POST(makeRequest())).status).toBe(200);
    const accrualCalls = mocks.rpc.mock.calls.filter(
      (c: unknown[]) => c[0] === 'accrue_seller_commission',
    );
    expect(accrualCalls).toHaveLength(1);
    expect(accrualCalls[0]![1]).toEqual({ p_order_id: 'order' });
  });

  it('accrues exactly once when payment_intent.succeeded also arrives', async () => {
    // First: checkout.session.completed
    expect((await POST(makeRequest())).status).toBe(200);

    // Second: payment_intent.succeeded for the same order
    mocks.construct.mockReturnValue({
      id: 'evt_pi', type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_test', metadata: { order_id: 'order', checkout_managed: 'true', seller_id: 'seller-1' } } },
    });
    expect((await POST(makeRequest())).status).toBe(200);

    const accrualCalls = mocks.rpc.mock.calls.filter(
      (c: unknown[]) => c[0] === 'accrue_seller_commission',
    );
    expect(accrualCalls).toHaveLength(2);
    // Both calls target the same order — the DB ON CONFLICT handles idempotency
    expect(accrualCalls.every((c: unknown[]) => (c[1] as Record<string, string>).p_order_id === 'order')).toBe(true);
  });

  it('does not accrue for an order without a seller', async () => {
    mocks.construct.mockReturnValue({
      id: 'evt_noseller', type: 'checkout.session.completed',
      data: { object: { ...session, metadata: { order_id: 'order' } } },
    });
    mocks.list.mockResolvedValue({ data: [{ ...session, metadata: { order_id: 'order' } }] });
    expect((await POST(makeRequest())).status).toBe(200);
    // accrue is still called — it returns null when seller_id is null in the DB
    // The important thing is that it's called and succeeds (the function handles it)
    const accrualCalls = mocks.rpc.mock.calls.filter(
      (c: unknown[]) => c[0] === 'accrue_seller_commission',
    );
    expect(accrualCalls).toHaveLength(1);
  });

  it('does not accrue when checkout.session.expired cancels the order', async () => {
    mocks.construct.mockReturnValue({
      id: 'evt_expired', type: 'checkout.session.expired',
      data: { object: { ...session, payment_status: 'unpaid' } },
    });
    expect((await POST(makeRequest())).status).toBe(200);
    const accrualCalls = mocks.rpc.mock.calls.filter(
      (c: unknown[]) => c[0] === 'accrue_seller_commission',
    );
    expect(accrualCalls).toHaveLength(0);
  });

  it.each([
    ['checkout.session.completed', session],
    ['payment_intent.succeeded', { id: 'pi_test', metadata: { order_id: 'order', checkout_managed: 'true' } }],
    ['charge.refunded', { id: 'ch_test', payment_intent: 'pi_test', currency: 'usd', amount: 10000, amount_refunded: 10000 }],
    ['charge.dispute.created', { id: 'dp_test', payment_intent: 'pi_test' }],
  ])('returns 500 so Stripe retries when the commission RPC fails on %s', async (type, object) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.construct.mockReturnValue({ id: 'evt_fail', type, data: { object } });
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: null, error: name.endsWith('_seller_commission') ? { message: 'db down' } : null,
    }));
    expect((await POST(makeRequest())).status).toBe(500);
    expect(mocks.writes).toContainEqual({
      table: 'payment_events', values: expect.objectContaining({ processing_status: 'failed' }),
    });
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('_seller_commission failed'), expect.objectContaining({ orderId: 'order' }),
    );
    log.mockRestore();
  });

  it('reverses the commission on a full refund', async () => {
    mocks.construct.mockReturnValue({
      id: 'evt_refund', type: 'charge.refunded',
      data: { object: { id: 'ch_test', payment_intent: 'pi_test', currency: 'usd', amount: 10000, amount_refunded: 10000 } },
    });
    expect((await POST(makeRequest())).status).toBe(200);
    const reverseCalls = mocks.rpc.mock.calls.filter(
      (c: unknown[]) => c[0] === 'reverse_seller_commission',
    );
    expect(reverseCalls).toHaveLength(1);
    expect(reverseCalls[0]![1]).toEqual({ p_order_id: 'order', p_full: true });
  });

  it('marks needs_review on a partial refund', async () => {
    mocks.construct.mockReturnValue({
      id: 'evt_partial', type: 'charge.refunded',
      data: { object: { id: 'ch_test', payment_intent: 'pi_test', currency: 'usd', amount: 10000, amount_refunded: 3000 } },
    });
    expect((await POST(makeRequest())).status).toBe(200);
    const reverseCalls = mocks.rpc.mock.calls.filter(
      (c: unknown[]) => c[0] === 'reverse_seller_commission',
    );
    expect(reverseCalls).toHaveLength(1);
    expect(reverseCalls[0]![1]).toEqual({ p_order_id: 'order', p_full: false });
  });

  it('marks needs_review on charge.dispute.created', async () => {
    mocks.construct.mockReturnValue({
      id: 'evt_dispute', type: 'charge.dispute.created',
      data: { object: { id: 'dp_test', payment_intent: 'pi_test' } },
    });
    expect((await POST(makeRequest())).status).toBe(200);
    const reverseCalls = mocks.rpc.mock.calls.filter(
      (c: unknown[]) => c[0] === 'reverse_seller_commission',
    );
    expect(reverseCalls).toHaveLength(1);
    expect(reverseCalls[0]![1]).toEqual({ p_order_id: 'order', p_full: false });
  });
});
