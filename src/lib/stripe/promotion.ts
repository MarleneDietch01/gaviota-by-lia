import 'server-only';
import type Stripe from 'stripe';
import { GAVIOTA_PROMOTION } from '@/lib/commerce/promotion';

const GAVIOTA_COUPON_ID = 'gaviota10-products-v1';

/** Provision a reusable percent-off coupon in Stripe. */
export async function ensurePercentCoupon(
  stripe: Stripe,
  percentOff: number,
  couponId?: string,
  label?: string,
): Promise<string> {
  const id = couponId ?? `gbl-percent-${percentOff}-v1`;
  const name = label ?? `${percentOff}% off`;

  let coupon: Stripe.Coupon;
  try {
    coupon = await stripe.coupons.retrieve(id);
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'resource_missing') throw error;
    try {
      coupon = await stripe.coupons.create({
        id,
        name,
        percent_off: percentOff,
        duration: 'once',
        metadata: { source: 'gbl-auto' },
      }, { idempotencyKey: `create-${id}` });
    } catch (createError) {
      try { coupon = await stripe.coupons.retrieve(id); }
      catch { throw createError; }
    }
  }

  if (!coupon.valid || coupon.percent_off !== percentOff ||
      coupon.amount_off !== null || coupon.applies_to?.products?.length) {
    throw new Error('promotion_not_available');
  }
  return coupon.id;
}

/** One reusable coupon per Stripe account/mode, provisioned on first use. */
export async function ensureGaviotaCoupon(stripe: Stripe): Promise<string> {
  return ensurePercentCoupon(
    stripe,
    GAVIOTA_PROMOTION.percentOff,
    GAVIOTA_COUPON_ID,
    `${GAVIOTA_PROMOTION.code} · ${GAVIOTA_PROMOTION.percentOff}%`,
  );
}
