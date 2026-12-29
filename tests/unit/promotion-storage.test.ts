import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let storage: Record<string, string> = {};
const events: string[] = [];

beforeEach(() => {
  storage = {};
  events.length = 0;
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage[key] ?? null,
      setItem: (key: string, value: string) => { storage[key] = value; },
      removeItem: (key: string) => { delete storage[key]; },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: (e: { type: string }) => { events.push(e.type); },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('promotion storage', () => {
  it('persists a well-formed seller code', async () => {
    const { savePromotion, getSavedPromotion } = await import('@/lib/commerce/promotion-storage');
    savePromotion('ANA-VEGA');
    expect(getSavedPromotion()).toBe('ANA-VEGA');
    expect(storage['gaviota.promotion.v1']).toBe('ANA-VEGA');
  });

  it('still persists GAVIOTA10', async () => {
    const { savePromotion, getSavedPromotion } = await import('@/lib/commerce/promotion-storage');
    savePromotion('GAVIOTA10');
    expect(getSavedPromotion()).toBe('GAVIOTA10');
  });

  it('drops a malformed code', async () => {
    const { savePromotion, getSavedPromotion } = await import('@/lib/commerce/promotion-storage');
    savePromotion('no spaces allowed!');
    expect(getSavedPromotion()).toBeNull();
    expect(storage['gaviota.promotion.v1']).toBeUndefined();
  });

  it('replaces the stored code — last one wins', async () => {
    const { savePromotion, getSavedPromotion } = await import('@/lib/commerce/promotion-storage');
    savePromotion('GAVIOTA10');
    expect(getSavedPromotion()).toBe('GAVIOTA10');
    savePromotion('ANA-VEGA');
    expect(getSavedPromotion()).toBe('ANA-VEGA');
    savePromotion('GAVIOTA10');
    expect(getSavedPromotion()).toBe('GAVIOTA10');
  });
});
