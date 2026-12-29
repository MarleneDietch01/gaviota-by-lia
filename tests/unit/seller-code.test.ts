import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { parseCheckoutCode } from '@/lib/commerce/promotion';
import { resolveSellerCode } from '@/lib/commerce/seller-code';

describe('parseCheckoutCode', () => {
  it.each([
    ['LIA-ANA', 'LIA-ANA'],
    ['lia-ana', 'LIA-ANA'],
    [' Lia_Ana ', 'LIA_ANA'],
    ['ABC', 'ABC'],
    ['a'.repeat(32), 'A'.repeat(32)],
  ])('accepts well-formed code %s → %s', (input, expected) => {
    expect(parseCheckoutCode(input)).toEqual({ ok: true, code: expected });
  });

  it.each([undefined, null, '', '   '])('allows no code (%s)', (v) => {
    expect(parseCheckoutCode(v)).toEqual({ ok: true, code: null });
  });

  it.each([
    'ab',
    'x'.repeat(33),
    'LIA ANA',
    'LIA@ANA',
    10,
    ['LIA'],
  ])('rejects %s', (v) => {
    expect(parseCheckoutCode(v)).toEqual({ ok: false, error: 'invalid_promotion_code' });
  });
});

describe('resolveSellerCode', () => {
  function mockAdmin(rows: Record<string, unknown>[] | null, error: { message: string } | null = null) {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: rows && rows.length > 0 ? rows[0] : null,
      error,
    });
    const eqStatus = vi.fn().mockReturnValue({ maybeSingle });
    const eqCode = vi.fn().mockReturnValue({ eq: eqStatus });
    const select = vi.fn().mockReturnValue({ eq: eqCode });
    const from = vi.fn().mockReturnValue({ select });
    return { from, select, eqCode, eqStatus, maybeSingle } as const;
  }

  it('returns the seller for an active code', async () => {
    const row = { id: 'sid-1', code: 'ANA-VEGA', commission_rate: 1500, customer_discount_percent: 5 };
    const admin = mockAdmin([row]);
    const result = await resolveSellerCode(admin as any, 'ANA-VEGA');
    expect(result).toEqual({
      id: 'sid-1',
      code: 'ANA-VEGA',
      commissionRate: 1500,
      discountPercent: 5,
    });
  });

  it('returns null for an archived seller', async () => {
    const admin = mockAdmin([]);
    const result = await resolveSellerCode(admin as any, 'OLD-CODE');
    expect(result).toBeNull();
  });

  it('returns null for an unknown code', async () => {
    const admin = mockAdmin([]);
    const result = await resolveSellerCode(admin as any, 'NOPE');
    expect(result).toBeNull();
  });

  it('queries with the normalized uppercase code', async () => {
    const admin = mockAdmin([]);
    await resolveSellerCode(admin as any, 'lia-ana');
    expect(admin.eqCode).toHaveBeenCalledWith('code', 'LIA-ANA');
  });
});
