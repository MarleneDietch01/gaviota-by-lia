import { existsSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { getProductVideo, PRODUCT_VIDEOS } from '@/lib/catalog/product-videos';
import { getSection } from '@/lib/content/sections';

vi.mock('server-only', () => ({}));

const MAX_BYTES = 2_000_000;

describe('product videos', () => {
  it.each(Object.entries(PRODUCT_VIDEOS))('%s ships both formats and a poster', (_slug, video) => {
    for (const file of [video.mp4, video.webm, video.poster]) {
      expect(existsSync(`public${file}`), file).toBe(true);
    }
    expect(statSync(`public${video.mp4}`).size).toBeLessThan(MAX_BYTES);
    expect(statSync(`public${video.webm}`).size).toBeLessThan(MAX_BYTES);
    expect(Math.min(video.width, video.height)).toBeLessThanOrEqual(720);
  });

  it('leaves no file in public/videos without a product', () => {
    const used = Object.values(PRODUCT_VIDEOS).flatMap((v) => [v.mp4, v.webm, v.poster]);
    expect(readdirSync('public/videos').map((name) => `/videos/${name}`).sort()).toEqual(used.sort());
  });

  it('returns nothing for a product without video', () => {
    expect(getProductVideo('tonico-para-barba')).toBeUndefined();
    expect(getProductVideo('toString')).toBeUndefined();
  });

  it.each(['es', 'en'] as const)('home section (%s) does not present them as customer videos', async (locale) => {
    const section = await getSection('home.videos', locale);
    expect(section?.title).toBeTruthy();
    expect(JSON.stringify(section)).not.toMatch(/client|customer|comunidad|community|reseñ|review/i);
  });
});
