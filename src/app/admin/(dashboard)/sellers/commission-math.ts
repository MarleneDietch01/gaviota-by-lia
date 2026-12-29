import { GAVIOTA_PROMOTION } from '@/lib/commerce/promotion';
import { type Cents } from '@/lib/commerce/money';

export function parseCommissionRate(input: string): number {
  const value = Number(input);
  if (!Number.isFinite(value) || value <= 0 || value > 100) {
    throw new RangeError(`Commission rate must be between 0 (exclusive) and 100: got "${input}"`);
  }
  return Math.round(value * 100);
}

const CHECKOUT_CODE_RE = /^[A-Za-z0-9_-]{3,32}$/;

export function validateSellerCode(code: string): boolean {
  if (!code || !CHECKOUT_CODE_RE.test(code)) return false;
  if (code.toUpperCase() === GAVIOTA_PROMOTION.code) return false;
  return true;
}

export function pendingBalance(rows: { status: string; commission_amount: number }[]): Cents {
  return rows
    .filter((r) => r.status === 'pending')
    .reduce((sum, r) => sum + r.commission_amount, 0) as Cents;
}

/** Comisiones ya pagadas cuyo pedido se reembolsó después: dinero que ya salió. */
export function paidThenReversed(rows: { status: string; paid_at: string | null; commission_amount: number }[]): Cents {
  return rows
    .filter((r) => r.status === 'reversed' && r.paid_at)
    .reduce((sum, r) => sum + r.commission_amount, 0) as Cents;
}

/** Mantener una comisión ya pagada la devuelve a 'paid', no a 'pending': si no, se pagaría dos veces. */
export function resolvedReview(decision: 'keep' | 'reverse', paidAt: string | null) {
  return decision === 'reverse'
    ? { status: 'reversed', reversed_at: new Date().toISOString() }
    : { status: paidAt ? 'paid' : 'pending', review_reason: null };
}
