import { FillEditorialImage } from '@/components/media/site-image';
import { ProductVideoPlayer } from '@/components/products/product-video-player';
import { LinkButton } from '@/components/ui/button';
import { Section } from '@/components/ui/layout-primitives';
import { Reveal } from '@/components/ui/reveal';
import { getProductVideo } from '@/lib/catalog/product-videos';
import { getSection } from '@/lib/content/sections';
import { localizedHref, pick, type Locale } from '@/lib/i18n';

/**
 * Campaña destacada — bloque a sangre sobre vino.
 *
 * `padding="none"` es una PROP, no `className="py-0"`. La versión anterior
 * pasaba `py-0 lg:py-0` por className y perdía contra el `py-28` de la base:
 * la sección "a sangre" quedaba con 112px de banda ciruela arriba y abajo.
 * Ver el comentario de `lib/utils/cn.ts`.
 */
export async function Campaign({ locale }: { locale: Locale }) {
  const c = await getSection('home.campaign', locale);
  if (!c) return null;

  const scrubVideo = getProductVideo('exfoliante-de-coco');

  return (
    <Section tone="espresso" padding="none" labelledBy="campaign-title" className="overflow-hidden">
      <div className="grid lg:grid-cols-2">
        <div className="flex items-center justify-center px-5 py-10 sm:px-8 sm:py-14 lg:px-12 lg:py-20">
          {scrubVideo ? (
            <div className="frame-arch w-full max-w-[22rem]">
              <ProductVideoPlayer
                variant="reel"
                video={scrubVideo}
                label={pick(locale, 'Coconut Body Scrub video', 'Vídeo del Exfoliante de Coco')}
                locale={locale}
              />
            </div>
          ) : (
            <div className="campaign-visual relative min-h-[22rem] w-full overflow-hidden sm:min-h-[26rem] lg:min-h-[48rem]">
              <FillEditorialImage
                src="/images/gaviota/editorial/campaign-labios.jpg"
                alt={pick(
                  locale,
                  'Woman holding a small gold Gaviota by Lia jar, one finger to her lips',
                  'Mujer sosteniendo un pequeño tarro dorado de Gaviota by Lia, con un dedo sobre los labios',
                )}
                sizes="(min-width: 1024px) 50vw, 100vw"
                focal="50% 4%"
              />
              <span aria-hidden="true" className="campaign-visual-glow" />
            </div>
          )}
        </div>

        <div className="flex items-center px-5 py-14 sm:px-8 sm:py-20 lg:px-16 lg:py-24 xl:px-20">
          <Reveal className="max-w-[30rem]">
            {c.eyebrow ? (
              <p className="eyebrow mb-4 text-on-dark-soft">{c.eyebrow}</p>
            ) : null}

            <hr aria-hidden="true" className="rule-gold mb-5 w-16" />

            <h2 id="campaign-title" className="text-h2 text-on-dark">
              {pick(locale, 'Softness, made into a ', 'Suavidad que se convierte en ')}
              <span className="accent-word">ritual</span>.
            </h2>

            {c.body ? (
              <p className="mt-6 text-lead leading-relaxed text-on-dark-soft">{c.body}</p>
            ) : null}

            {c.buttonLabel && c.buttonUrl ? (
              <div className="mt-9">
                <LinkButton
                  href={localizedHref(locale, c.buttonUrl)}
                  variant="onDark"
                  size="lg"
                >
                  {c.buttonLabel}
                </LinkButton>
              </div>
            ) : null}
          </Reveal>
        </div>
      </div>
    </Section>
  );
}
