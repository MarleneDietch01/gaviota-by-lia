import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({
  validate: vi.fn(),
  shipping: vi.fn(),
  pending: vi.fn(),
  gaviotaCoupon: vi.fn(),
  ensurePercentCoupon: vi.fn(),
  create: vi.fn(),
  update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
  resolveSeller: vi.fn(),
  rateLimit: vi.fn(),
}));
vi.mock('@/lib/commerce/checkout', () => ({
  validateCheckoutLines: mocks.validate,
  computeShipping: mocks.shipping,
  createPendingOrder: mocks.pending,
}));
vi.mock('@/lib/stripe/promotion', () => ({
  ensureGaviotaCoupon: mocks.gaviotaCoupon,
  ensurePercentCoupon: mocks.ensurePercentCoupon,
}));
vi.mock('@/lib/stripe/client', () => ({
  getStripeClient: () => ({ checkout: { sessions: { create: mocks.create } } }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => ({ from: () => ({ update: mocks.update }) }),
}));
vi.mock('@/lib/security/rate-limit', () => ({ checkRateLimit: mocks.rateLimit }));
vi.mock('@/lib/security/origin', () => ({ isSameOriginRequest: () => true }));
vi.mock('@/lib/commerce/seller-code', () => ({
  resolveSellerCode: mocks.resolveSeller,
}));
import { POST } from '@/app/api/checkout/route';

function request(extra: Record<string, unknown> = {}) {
  return new NextRequest('https://example.com/api/checkout', {
    method: 'POST',
    body: JSON.stringify({
      lines: [{ slug: 'scrub', quantity: 2 }],
      lang: 'en',
      ...extra,
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rateLimit.mockResolvedValue(true);
  mocks.validate.mockResolvedValue({
    ok: true,
    result: {
      subtotal: 8000,
      items: [{
        productId: 'product', variantId: 'variant', slug: 'scrub',
        name: 'Body Scrub', unitPrice: 4000, quantity: 2, imageUrl: '/images/scrub.jpg',
      }],
    },
  });
  mocks.shipping.mockResolvedValue({ shippingCents: 1400, freeShippingApplied: false });
  mocks.pending.mockResolvedValue({ orderId: 'order', orderNumber: 'TEST' });
  mocks.gaviotaCoupon.mockResolvedValue('gaviota10-products-v1');
  mocks.ensurePercentCoupon.mockResolvedValue('gbl-percent-5-v1');
  mocks.create.mockResolvedValue({ id: 'cs_test', url: 'https://checkout.stripe.com/test' });
  mocks.resolveSeller.mockResolvedValue(null);
});

describe('seller checkout attribution', () => {
  it('attributes the order to the seller and keeps the price when discount is null', async () => {
    mocks.resolveSeller.mockResolvedValue({
      id: 'seller-1', code: 'ANA-VEGA', commissionRate: 1500, discountPercent: null,
    });
    const response = await POST(request({ promotionCode: 'ANA-VEGA' }));
    expect(response.status).toBe(200);
    expect(mocks.pending).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sellerId: 'seller-1',
        sellerCode: 'ANA-VEGA',
        discount: 0,
      }),
    );
    const session = mocks.create.mock.calls[0]![0];
    expect(session.discounts).toBeUndefined();
  });

  it('applies the seller discount when customer_discount_percent is set', async () => {
    mocks.resolveSeller.mockResolvedValue({
      id: 'seller-2', code: 'LIA-PRO', commissionRate: 1000, discountPercent: 5,
    });
    const response = await POST(request({ promotionCode: 'LIA-PRO' }));
    expect(response.status).toBe(200);
    expect(mocks.pending).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ discount: 400 }),
    );
    const session = mocks.create.mock.calls[0]![0];
    expect(session.discounts).toEqual([{ coupon: 'gbl-percent-5-v1' }]);
  });

  it('rejects an unknown code with invalid_promotion_code and creates no order', async () => {
    mocks.resolveSeller.mockResolvedValue(null);
    const response = await POST(request({ promotionCode: 'UNKNOWN-CODE' }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_promotion_code' });
    expect(mocks.pending).not.toHaveBeenCalled();
  });

  it('does not look up seller codes once the IP is rate limited', async () => {
    mocks.rateLimit.mockResolvedValue(false);
    const response = await POST(request({ promotionCode: 'ANA-VEGA' }));
    expect(response.status).toBe(429);
    expect(mocks.resolveSeller).not.toHaveBeenCalled();
  });

  it('still applies GAVIOTA10 exactly as before', async () => {
    const response = await POST(request({ promotionCode: 'GAVIOTA10' }));
    expect(response.status).toBe(200);
    expect(mocks.resolveSeller).not.toHaveBeenCalled();
    expect(mocks.pending).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ promotionCode: 'GAVIOTA10', discount: 800 }),
    );
    const session = mocks.create.mock.calls[0]![0];
    expect(session.discounts).toEqual([{ coupon: 'gaviota10-products-v1' }]);
  });

  it('puts seller_id and seller_code in the Stripe session metadata', async () => {
    mocks.resolveSeller.mockResolvedValue({
      id: 'seller-1', code: 'ANA-VEGA', commissionRate: 1500, discountPercent: null,
    });
    const response = await POST(request({ promotionCode: 'ANA-VEGA' }));
    expect(response.status).toBe(200);
    const session = mocks.create.mock.calls[0]![0];
    expect(session.metadata).toMatchObject({ seller_id: 'seller-1', seller_code: 'ANA-VEGA' });
  });

  it('puts seller_id in payment_intent_data.metadata', async () => {
    mocks.resolveSeller.mockResolvedValue({
      id: 'seller-1', code: 'ANA-VEGA', commissionRate: 1500, discountPercent: null,
    });
    const response = await POST(request({ promotionCode: 'ANA-VEGA' }));
    expect(response.status).toBe(200);
    const session = mocks.create.mock.calls[0]![0];
    expect(session.payment_intent_data.metadata).toMatchObject({ seller_id: 'seller-1' });
  });
});

describe('product photos on the Stripe payment page', () => {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const uploaded = 'https://project.supabase.co/storage/v1/object/public/product-images/cream/main.jpg';

  it.each([
    ['keeps the address of a photo uploaded from the panel', uploaded, uploaded],
    ['completes the address of a photo shipped with the site', '/images/scrub.jpg', new URL('/images/scrub.jpg', siteUrl).href],
  ])('%s', async (_name, imageUrl, expected) => {
    mocks.validate.mockResolvedValue({
      ok: true,
      result: {
        subtotal: 4000,
        items: [{
          productId: 'product', variantId: 'variant', slug: 'cream',
          name: 'Cream', unitPrice: 4000, quantity: 1, imageUrl,
        }],
      },
    });
    const response = await POST(request());
    expect(response.status).toBe(200);
    const session = mocks.create.mock.calls[0]![0];
    expect(session.line_items[0].price_data.product_data.images).toEqual([expected]);
  });
});
