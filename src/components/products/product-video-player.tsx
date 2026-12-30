'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pause, Play } from 'lucide-react';
import { ProductImage } from '@/components/media/site-image';
import type { ProductVideo } from '@/lib/catalog/product-videos';
import { pick, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
/** Parte de la tarjeta que debe verse para reproducir. */
const VISIBLE_RATIO = 0.5;

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** En el servidor se asume `true`: nunca se sirve un `autoplay` que haya que retirar. */
function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
}

/**
 * Vídeo de producto: en silencio, en bucle y con reproducción automática salvo
 * que se haya pedido menos movimiento. El botón de pausa es obligatorio y no un
 * adorno: WCAG 2.2.2 lo exige para movimiento automático de más de 5 segundos,
 * y con movimiento reducido es la forma de iniciar el vídeo.
 *
 * `variant`:
 *   · `gallery` — ficha de producto. Se monta al elegir la miniatura, así que
 *     empieza a cargar enseguida.
 *   · `reel` — tarjeta 9:16 dentro de una página larga. No descarga nada hasta
 *     que se ve media tarjeta, y se pausa al salir de pantalla. El póster es una
 *     imagen `lazy` DEBAJO del vídeo y no el atributo `poster`: el navegador
 *     descarga ese atributo al cargar la página aunque haya `preload="none"`.
 */
export function ProductVideoPlayer({
  video,
  label,
  locale,
  variant = 'gallery',
}: {
  video: ProductVideo;
  label: string;
  locale: Locale;
  variant?: 'gallery' | 'reel';
}) {
  const isReel = variant === 'reel';
  const videoRef = useRef<HTMLVideoElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [playing, setPlaying] = useState(false);
  /** Una pausa pedida a mano se respeta aunque la tarjeta salga y vuelva a entrar. */
  const pausedByUser = useRef(false);

  useEffect(() => {
    if (reducedMotion) videoRef.current?.pause();
  }, [reducedMotion]);

  useEffect(() => {
    const element = videoRef.current;
    if (!isReel || !element || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        // La proporción y no `isIntersecting`: con umbral, no todos los
        // navegadores lo calculan igual. La última entrada es el estado actual.
        const visible = (entries.at(-1)?.intersectionRatio ?? 0) >= VISIBLE_RATIO;
        if (!visible) {
          element.pause();
        } else if (!reducedMotion && !pausedByUser.current) {
          element.play().catch(() => undefined);
        }
      },
      { threshold: VISIBLE_RATIO },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [isReel, reducedMotion]);

  const toggle = () => {
    const element = videoRef.current;
    if (!element) return;
    if (element.paused) {
      pausedByUser.current = false;
      // El navegador puede negarse (ahorro de batería): se queda el póster.
      element.play().catch(() => undefined);
    } else {
      pausedByUser.current = true;
      element.pause();
    }
  };

  const Icon = playing ? Pause : Play;

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-md bg-powder',
        isReel ? 'aspect-[9/16]' : 'aspect-square',
      )}
    >
      {isReel ? (
        <ProductImage
          src={video.poster}
          alt=""
          width={video.width}
          height={video.height}
          sizes="(max-width: 639px) 72vw, (max-width: 1199px) 30vw, 340px"
          className="absolute inset-0 object-cover"
        />
      ) : null}
      <video
        ref={videoRef}
        aria-label={label}
        poster={isReel ? undefined : video.poster}
        width={video.width}
        height={video.height}
        muted
        loop
        playsInline
        autoPlay={!isReel && !reducedMotion}
        preload={isReel || reducedMotion ? 'none' : 'auto'}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className={cn(
          'relative size-full object-center',
          isReel ? 'object-cover' : 'object-contain',
        )}
      >
        <source src={video.webm} type="video/webm" />
        <source src={video.mp4} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={toggle}
        aria-label={`${
          playing ? pick(locale, 'Pause', 'Pausar') : pick(locale, 'Play', 'Reproducir')
        }: ${label}`}
        className="absolute bottom-3 right-3 z-20 inline-flex size-11 items-center justify-center rounded-pill bg-white-warm text-ink shadow-lift transition-colors hover:bg-ivory"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
