import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { ProductVideoPlayer } from '@/components/products/product-video-player';
import { Container, Section, SectionHeader } from '@/components/ui/layout-primitives';
import { getProductVideo, PRODUCT_VIDEOS } from '@/lib/catalog/product-videos';
import { getAllProducts } from '@/lib/catalog/products';
import { getSection } from '@/lib/content/sections';
import { localizedHref, pick, type Locale } from '@/lib/i18n';

/**
 * Vídeos de producto en vertical, estilo reel.
 *
 * Va justo después del kit porque enseña en movimiento lo que se acaba de
 * ofrecer: el exfoliante, el aceite y el kit que los reúne.
 *
 * Son vídeos de la MARCA. No se presentan como contenido de clientas.
 *
 * Solo salen productos publicados: si uno se retira desde /admin, su tarjeta
 * desaparece en vez de enlazar a un 404.
 *
 * Sin `Reveal`: ya hay movimiento de sobra en la sección.
 */
export async function ProductVideos({ locale }: { locale: Locale }) {
  const c = await getSection('home.videos', locale);
  if (!c) return null;

  const products = await getAllProducts(locale);
  const items = Object.keys(PRODUCT_VIDEOS).flatMap((slug) => {
    const product = products.find((item) => item.slug === slug);
    const video = getProductVideo(slug);
    return product && video ? [{ slug, name: product.name, video }] : [];
  });
  if (items.length === 0) return null;

  return (
    <Section tone="white" labelledBy="videos-title">
      <Container>
        <SectionHeader
          id="videos-title"
          eyebrow={c.eyebrow}
          title={c.title ?? ''}
          subtitle={c.subtitle}
        />

        {/* Móvil: carrusel a sangre, igual que la colección pero sin el
            difuminado del borde, que taparía el botón de pausa de la última
            tarjeta. Desde `sm`, tres columnas. */}
        <ul
          className={
            '-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 ' +
            '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden ' +
            'sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0 lg:gap-8'
          }
        >
          {items.map(({ slug, name, video }) => (
            <li key={slug} className="group relative w-[72%] shrink-0 snap-start sm:w-auto sm:shrink">
              <ProductVideoPlayer
                variant="reel"
                video={video}
                label={pick(locale, `${name} video`, `Vídeo de ${name}`)}
                locale={locale}
              />
              {/* El enlace se extiende sobre toda la tarjeta; el botón de pausa
                  queda por encima (`z-20`) y sigue siendo independiente. */}
              <Link
                href={localizedHref(locale, `/products/${slug}`)}
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink transition-colors after:absolute after:inset-0 after:z-10 hover:text-gold-deep"
              >
                {name}
                <ArrowRight
                  className="size-4 shrink-0 text-gold-deep transition-transform duration-300 ease-soft motion-safe:group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}
