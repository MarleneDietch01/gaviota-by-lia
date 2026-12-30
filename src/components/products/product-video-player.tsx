'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pause, Play } from 'lucide-react';
import type { ProductVideo } from '@/lib/catalog/product-videos';
import { pick, type Locale } from '@/lib/i18n';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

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
 */
export function ProductVideoPlayer({
  video,
  label,
  locale,
}: {
  video: ProductVideo;
  label: string;
  locale: Locale;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (reducedMotion) videoRef.current?.pause();
  }, [reducedMotion]);

  const toggle = () => {
    const element = videoRef.current;
    if (!element) return;
    if (element.paused) {
      // El navegador puede negarse (ahorro de batería): se queda el póster.
      element.play().catch(() => undefined);
    } else {
      element.pause();
    }
  };

  const Icon = playing ? Pause : Play;

  return (
    <div className="relative aspect-square overflow-hidden rounded-md bg-powder">
      <video
        ref={videoRef}
        aria-label={label}
        poster={video.poster}
        width={video.width}
        height={video.height}
        muted
        loop
        playsInline
        autoPlay={!reducedMotion}
        preload={reducedMotion ? 'none' : 'auto'}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="size-full object-contain object-center"
      >
        <source src={video.webm} type="video/webm" />
        <source src={video.mp4} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={toggle}
        aria-label={
          playing
            ? pick(locale, 'Pause video', 'Pausar vídeo')
            : pick(locale, 'Play video', 'Reproducir vídeo')
        }
        className="absolute bottom-3 right-3 inline-flex size-11 items-center justify-center rounded-pill bg-white-warm text-ink shadow-lift transition-colors hover:bg-ivory"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
