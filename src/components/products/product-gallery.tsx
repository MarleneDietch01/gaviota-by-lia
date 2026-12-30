'use client';

import { useState } from 'react';
import { Play } from 'lucide-react';
import { ProductImage } from '@/components/media/site-image';
import { ProductPackshot } from '@/components/products/product-packshot';
import { ProductVideoPlayer } from '@/components/products/product-video-player';
import type { ProductVideo } from '@/lib/catalog/product-videos';
import { pick, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';

export interface GalleryImage {
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Galería de producto, lista para 1-N fotos y un vídeo opcional.
 *
 * Hoy TODOS los productos tienen exactamente 1 foto real (verificado contra
 * producción antes de construir esto) — con 1 imagen, esto se ve y se
 * comporta exactamente igual que el `ProductPackshot` de antes: mismo tilt
 * 3D, sin tira de miniaturas, sin espacio reservado de sobra. La tira de
 * miniaturas solo aparece cuando `images.length > 1`, así que no hay ningún
 * elemento visual "vacío" esperando fotos que todavía no existen.
 *
 * El vídeo es la última miniatura y se monta solo al elegirlo: la foto sigue
 * siendo lo primero que carga y quien no abre el vídeo no lo descarga.
 */
export function ProductGallery({
  images,
  video,
  productName,
  locale,
  priority = false,
}: {
  images: readonly GalleryImage[];
  video?: ProductVideo | undefined;
  productName: string;
  locale: Locale;
  priority?: boolean;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const active = images[activeIndex] ?? images[0]!;
  const videoIndex = images.length;
  const videoLabel = pick(locale, `${productName} video`, `Vídeo de ${productName}`);
  const thumbnailClass = (index: number) =>
    cn(
      'size-16 shrink-0 overflow-hidden rounded-xs border transition-colors',
      index === activeIndex ? 'border-gold-deep' : 'border-line hover:border-line-strong',
    );

  return (
    <div>
      {video && activeIndex === videoIndex ? (
        <ProductVideoPlayer video={video} label={videoLabel} locale={locale} />
      ) : (
        <ProductPackshot
          src={active.src}
          alt={active.alt}
          width={active.width}
          height={active.height}
          priority={priority}
        />
      )}

      {images.length > 1 || video ? (
        <div
          role="tablist"
          aria-label={
            video
              ? pick(locale, 'Product photos and video', 'Fotos y vídeo del producto')
              : pick(locale, 'Product photos', 'Fotos del producto')
          }
          className="mt-4 flex gap-2"
        >
          {images.map((image, index) => (
            <button
              key={image.src}
              type="button"
              role="tab"
              aria-selected={index === activeIndex}
              aria-label={image.alt}
              onClick={() => setActiveIndex(index)}
              className={thumbnailClass(index)}
            >
              <ProductImage src={image.src} alt="" width={image.width} height={image.height} sizes="64px" />
            </button>
          ))}
          {video ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeIndex === videoIndex}
              aria-label={videoLabel}
              onClick={() => setActiveIndex(videoIndex)}
              className={cn('relative', thumbnailClass(videoIndex))}
            >
              <ProductImage
                src={video.poster}
                alt=""
                width={video.width}
                height={video.height}
                sizes="64px"
                className="object-cover"
              />
              <span
                aria-hidden="true"
                className="absolute inset-0 m-auto flex size-7 items-center justify-center rounded-pill bg-white-warm text-ink shadow-subtle"
              >
                <Play className="size-3 fill-current" />
              </span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
