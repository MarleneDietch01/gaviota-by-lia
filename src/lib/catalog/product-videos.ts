/**
 * Vídeos de la galería de producto, por slug.
 *
 * Viven en `public/videos/` y no en la base de datos: `product_images` solo
 * admite fotos y /admin no tiene subida de vídeo. Los archivos no llevan pista
 * de audio, porque la galería siempre los reproduce en silencio.
 */
export interface ProductVideo {
  readonly mp4: string;
  readonly webm: string;
  /** Se ve mientras carga, sin reproducción automática y como miniatura. */
  readonly poster: string;
  readonly width: number;
  readonly height: number;
}

function productVideo(name: string, width: number, height: number): ProductVideo {
  return {
    mp4: `/videos/${name}.mp4`,
    webm: `/videos/${name}.webm`,
    poster: `/videos/${name}-poster.jpg`,
    width,
    height,
  };
}

export const PRODUCT_VIDEOS: Readonly<Record<string, ProductVideo>> = {
  'exfoliante-de-coco': productVideo('exfoliante-de-coco', 576, 1024),
  'aceite-anti-estrias': productVideo('aceite-anti-estrias', 464, 832),
  'kit-gaviota-completo': productVideo('kit-gaviota-completo', 464, 832),
};

export function getProductVideo(slug: string): ProductVideo | undefined {
  return Object.hasOwn(PRODUCT_VIDEOS, slug) ? PRODUCT_VIDEOS[slug] : undefined;
}
