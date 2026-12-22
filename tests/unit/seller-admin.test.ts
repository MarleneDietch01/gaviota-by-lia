import { describe, expect, it } from 'vitest';
import {
  parseCommissionRate,
  pendingBalance,
  validateSellerCode,
} from '@/app/admin/(dashboard)/sellers/commission-math';

describe('commission-math', () => {
  it('parses a commission rate of "10" into 1000 hundredths', () => {
    expect(parseCommissionRate('10')).toBe(1000);
  });

  it('parses "0.5" into 50 hundredths', () => {
    expect(parseCommissionRate('0.5')).toBe(50);
  });

  it('rejects a rate of 0', () => {
    expect(() => parseCommissionRate('0')).toThrow();
  });

  it('rejects a rate of 101', () => {
    expect(() => parseCommissionRate('101')).toThrow();
  });

  it('rejects a code that does not match the format', () => {
    expect(validateSellerCode('no spaces!')).toBe(false);
    expect(validateSellerCode('')).toBe(false);
    expect(validateSellerCode('ab')).toBe(false);
  });

  it('accepts a valid seller code', () => {
    expect(validateSellerCode('ANA-VEGA')).toBe(true);
    expect(validateSellerCode('ABC')).toBe(true);
  });

  it('rejects GAVIOTA10 as a seller code', () => {
    expect(validateSellerCode('GAVIOTA10')).toBe(false);
    expect(validateSellerCode('gaviota10')).toBe(false);
  });

  it('sums only pending commissions into the balance', () => {
    const rows = [
      { status: 'pending', commission_amount: 500 },
      { status: 'pending', commission_amount: 300 },
      { status: 'paid', commission_amount: 200 },
      { status: 'reversed', commission_amount: 100 },
      { status: 'needs_review', commission_amount: 150 },
    ];
    expect(pendingBalance(rows)).toBe(800);
  });

  it('returns 0 for an empty array', () => {
    expect(pendingBalance([])).toBe(0);
  });
});
