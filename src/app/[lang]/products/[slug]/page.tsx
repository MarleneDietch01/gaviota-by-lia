import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Clock } from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/whatsapp-icon';
import { whatsAppHref } from '@/lib/contact/whatsapp';
import { Breadcrumbs } from '@/components/navigation/breadcrumbs';
import { ProductCard } from '@/components/products/product-card';
import { BagNextStep, QuickAdd, FavoriteToggle } from '@/components/products/product-actions';
import { ProductGallery } from '@/components/products/product-gallery';
import { MobilePurchaseBar } from '@/components/products/mobile-purchase-bar';
import { ProductReviews } from '@/components/products/product-reviews';
import { getTrustPoints } from '@/components/sections/trust-strip';
import { Container, Rule, Section } from '@/components/ui/layout-primitives';
import { getProductVideo } from '@/lib/catalog/product-videos';
import { CATEGORIES, getAllProducts, getProductBySlug } from '@/lib/catalog/products';
import { formatMoney } from '@/lib/commerce/money';
import { BackInStockForm } from '@/components/subscriptions/subscribe-forms';
import { isLocale, localizedHref, pageAlternates, pick, socialMeta } from '@/lib/i18n';
import { getSiteUrl } from '@/lib/site-url';
import { breadcrumbJsonLd, jsonLdScript, productJsonLd } from '@/lib/structured-data';

type Props = PageProps<'/[lang]/products/[slug]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isLocale(lang)) return {};
  const product = await getProductBySlug(slug, lang);
  if (!product) return {};
  return {
    title: product.name,
    description: product.shortDescription,
    alternates: pageAlternates(lang, `/products/${slug}`),
    ...socialMeta(lang, `/products/${slug}`, product.shortDescription, {
      url: product.image,
      width: product.imageWidth,
      height: product.imageHeight,
      alt: product.imageAlt,
    }),
  };
}

export default async function ProductPage({ params }: Props) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const product = await getProductBySlug(slug, lang);
  if (!product) notFound();
  // Prioriza la misma categoría; si no alcanza para 3, rellena con el resto
  // del catálogo — nunca al revés, para que "también puede gustarte" de
  // verdad recomiende lo más parecido primero.
  const RELATED_COUNT = 3;
  const otherProducts = (await getAllProducts(lang)).filter((item) => item.slug !== slug);
  const sameCategory = otherProducts.filter((item) => item.categorySlug === product.categorySlug);
  const otherCategory = otherProducts.filter((item) => item.categorySlug !== product.categorySlug);
  const related = [...sameCategory, ...otherCategory].slice(0, RELATED_COUNT);

  const siteUrl = getSiteUrl();
  const category = CATEGORIES.find((item) => item.slug === product.categorySlug)!;
  const categoryName = lang === 'es' ? category.es : category.en;
  const breadcrumbItems = [
    { label: pick(lang, 'Shop', 'Tienda'), href: '/shop' },
    { label: categoryName, href: `/categories/${category.slug}` },
    { label: product.name },
  ];
  const trustPoints = getTrustPoints(lang);

  return (
    <div className="pb-24 lg:pb-0">
      {/* `jsonLdScript` escapa `<`: sin eso, un valor que contenga
          `</script>` cerraria la etiqueta y lo siguiente se ejecutaria. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(productJsonLd(product, lang, siteUrl)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(
            breadcrumbJsonLd([
              { name: pick(lang, 'Home', 'Inicio'), url: `${siteUrl}${localizedHref(lang, '/')}` },
              { name: pick(lang, 'Shop', 'Tienda'), url: `${siteUrl}${localizedHref(lang, '/shop')}` },
              { name: categoryName, url: `${siteUrl}${localizedHref(lang, `/categories/${category.slug}`)}` },
              { name: product.name, url: `${siteUrl}${localizedHref(lang, `/products/${product.slug}`)}` },
            ]),
          ),
        }}
      />
      <Section tone="ivory" padding="compact">
        <Container>
          <Breadcrumbs items={breadcrumbItems} locale={lang} />
          {/* Una sola columna en móvil, dos a partir de `lg`. El orden del DOM es
              el orden móvil: NOMBRE, foto, precio y compra. Antes la galería
              iba primero y el título empezaba cerca de y=777 px — se abría la
              ficha sin saber de qué producto era (auditoría del 2026-09-20).

              En escritorio no cambia nada: la cabecera y el bloque de compra
              se recolocan en la columna 2 con `col-start`/`row-start`, y la
              galería ocupa la columna 1 a lo alto de las dos filas. Es
              colocación de rejilla, no un segundo `<h1>` duplicado y oculto:
              el documento tiene un único encabezado, que es lo que leen los
              lectores de pantalla y los buscadores. `gap-y-0` en `lg` porque
              ahí el ritmo vertical de la columna derecha ya lo dan los
              márgenes propios de cada elemento. */}
          <div className="mt-6 flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-center lg:gap-x-20 lg:gap-y-0">
            <div className="lg:col-start-2 lg:row-start-1">
              <p className="eyebrow hero-rise text-gold-deep">
                {pick(lang, 'Body care', 'Cuidado corporal')}
              </p>
              <h1
                className="hero-rise mt-4 text-h1"
                style={{ '--rise-delay': '80ms' } as React.CSSProperties}
              >
                {product.name}
              </h1>
              <p
                className="hero-rise mt-5 text-lead text-body"
                style={{ '--rise-delay': '160ms' } as React.CSSProperties}
              >
                {product.shortDescription}
              </p>
              {product.contentComplete === false ? (
                <span className="hero-rise mt-2 inline-flex items-center gap-1 rounded-pill border border-dashed border-line-strong px-2 py-0.5 text-2xs font-bold uppercase tracking-[0.1em] text-muted">
                  <Clock className="size-2.5" strokeWidth={2} aria-hidden="true" />
                  {pick(lang, 'More detail coming', 'Ficha en ampliación')}
                </span>
              ) : null}
            </div>

            <div className="lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:self-center">
              <ProductGallery
                images={product.images}
                video={getProductVideo(product.slug)}
                productName={product.name}
                locale={lang}
                priority
              />
            </div>

            <div className="lg:col-start-2 lg:row-start-2 lg:py-5">
              <p
                className="hero-rise text-xl font-semibold lg:mt-6"
                style={{ '--rise-delay': '220ms' } as React.CSSProperties}
              >
                {formatMoney(product.price, 'USD', lang === 'es' ? 'es-US' : 'en-US')}
                {product.sizeLabel ? (
                  <span className="text-sm font-normal text-muted"> · {product.sizeLabel}</span>
                ) : null}
              </p>
              {/* Junto al precio va el dato que decide la compra: cómo y cada
                  cuánto se usa. Antes había aquí "Añade tu producto a la bolsa
                  y revisa el total antes de pagar" — una instrucción sobre el
                  propio sitio web, igual para los seis productos, en el sitio
                  de más valor de la página.

                  El texto sale de `usage_instructions`, editable desde
                  /admin/products, y trae justo lo que hace falta para decidir:
                  "después del baño, dos veces al día", "dos veces por semana",
                  "después de la depilación". No se resume ni se trocea — se
                  muestra tal cual lo escribió la marca.

                  Ya NO se repite abajo en el acordeón: ese queda para
                  ingredientes y precauciones, que son consulta, no decisión.
                  Si un producto no lo tiene cargado (hoy: Crema Hidratante),
                  aquí no aparece nada en vez de un rótulo vacío. */}
              {product.usageInstructions ? (
                <div
                  className="hero-rise mt-5"
                  style={{ '--rise-delay': '280ms' } as React.CSSProperties}
                >
                  <p className="eyebrow text-gold-deep">{pick(lang, 'How to use', 'Modo de uso')}</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-body">
                    {product.usageInstructions}
                  </p>
                </div>
              ) : null}
              <div
                className="hero-rise mt-7 flex max-w-md gap-3"
                style={{ '--rise-delay': '340ms' } as React.CSSProperties}
              >
                <QuickAdd slug={product.slug} productName={product.name} locale={lang} inStock={product.inStock} variant="solid" />
                <FavoriteToggle slug={product.slug} productName={product.name} locale={lang} />
              </div>
              {product.inStock ? null : (
                <div className="mt-5 max-w-md">
                  <BackInStockForm slug={product.slug} locale={lang} />
                </div>
              )}
              <BagNextStep locale={lang} />
              <a
                href={whatsAppHref(pick(lang, `Hello, I have a question about ${product.name}.`, `Hola, tengo una pregunta sobre ${product.name}.`))}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-body underline underline-offset-4 hover:text-ink lg:hidden"
              >
                <WhatsAppIcon className="size-4 shrink-0" aria-hidden="true" />
                {pick(lang, 'Questions? Ask us on WhatsApp', '¿Tienes dudas? Escríbenos por WhatsApp')}
                <span className="sr-only">{pick(lang, '(opens in a new tab)', '(se abre en una pestaña nueva)')}</span>
              </a>

              {/* Prueba de compra: datos operativos reales, visibles antes de
                  pedir la acción. No se añaden urgencias ni inventario falso. */}
              <ul className="mt-8 grid max-w-xl gap-4 border-y border-line py-5 sm:grid-cols-3 sm:gap-0">
                {trustPoints.map((point) => {
                  const Icon = point.icon;
                  return (
                    <li key={point.title} className="flex gap-3 sm:px-4 sm:first:pl-0 sm:not-last:border-r sm:not-last:border-line">
                      <Icon className="mt-0.5 size-4 shrink-0 text-gold-deep" aria-hidden="true" />
                      <div>
                        <p className="text-meta font-semibold leading-snug text-ink">{point.title}</p>
                        <p className="mt-0.5 text-caption leading-snug text-body">{point.body}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </Container>
      </Section>
      {/* `usageInstructions` ya NO cuenta aquí: subió junto al precio, así que
          un producto que solo tuviera eso pintaría una caja de acordeón vacía. */}
      {product.ingredients || product.precautions ? (
        <Section tone="powder">
          <Container>
            <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20">
              <div className="max-w-md">
                <p className="eyebrow mb-4 text-gold-ink">{pick(lang, 'The ritual', 'El ritual')}</p>
                <h2 className="text-h2">{pick(lang, 'Make time for your skin.', 'Haz espacio para tu piel.')}</h2>
                <p className="mt-5 text-lead text-body">
                  {pick(
                    lang,
                    'A few intentional minutes can turn everyday body care into a moment of your own.',
                    'Unos minutos intencionales pueden convertir el cuidado corporal de cada día en un momento tuyo.',
                  )}
                </p>
              </div>

              {/* Acordeones nativos, mismo patrón que el footer móvil
                  (`site-footer.tsx`): sin JS de cliente, `[&::-webkit-details-marker]:hidden`
                  para el icono propio. El primero abierto por defecto — es el
                  que más se consulta antes de comprar. */}
              <div className="divide-y divide-line-strong/60 rounded-sm bg-white-warm shadow-subtle">
                {/* Abierto por defecto: con "Modo de uso" ya arriba junto al
                    precio, ingredientes es lo primero que se consulta aquí. */}
                {product.ingredients ? (
                  <details className="group p-6 sm:p-8" open>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                      <span className="eyebrow text-gold-deep">{pick(lang, 'Ingredients', 'Ingredientes')}</span>
                      <span aria-hidden="true" className="text-lg text-gold-deep transition-transform duration-200 group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 text-body-sm leading-relaxed text-body">{product.ingredients}</p>
                  </details>
                ) : null}
                {product.precautions ? (
                  <details className="group p-6 sm:p-8">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                      <span className="eyebrow text-gold-deep">{pick(lang, 'Precautions', 'Precauciones')}</span>
                      <span aria-hidden="true" className="text-lg text-gold-deep transition-transform duration-200 group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 text-body-sm leading-relaxed text-body">{product.precautions}</p>
                  </details>
                ) : null}
              </div>
            </div>
          </Container>
        </Section>
      ) : null}
      <Section tone={product.ingredients || product.precautions ? 'ivory' : 'powder'}>
        <Container size="narrow">
          <ProductReviews slug={product.slug} locale={lang} />
        </Container>
      </Section>
      {related.length > 0 ? (
      <Section tone="white">
        <Container>
          <p className="eyebrow text-gold-deep">{pick(lang, 'Your next step', 'Tu siguiente paso')}</p>
          <h2 className="mt-4 text-h2">{pick(lang, 'Complete your ritual.', 'Completa tu ritual.')}</h2>
          <p className="mt-4 max-w-xl text-lead text-body">
            {pick(
              lang,
              'Pair it with other body-care essentials, chosen to accompany your routine.',
              'Acompáñalo con otros esenciales de cuidado corporal para seguir construyendo tu rutina.',
            )}
          </p>
          <Rule className="my-8" />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ProductCard key={item.slug} product={item} locale={lang} />
            ))}
          </div>
        </Container>
      </Section>
      ) : null}
      {/* La acción sigue disponible después de explorar ingredientes y productos
          relacionados. Solo aparece en móvil, donde el CTA de la ficha deja de
          estar visible al avanzar por la página. */}
      <MobilePurchaseBar
        slug={product.slug}
        productName={product.name}
        locale={lang}
        inStock={product.inStock}
        priceLabel={formatMoney(product.price, 'USD', lang === 'es' ? 'es-US' : 'en-US')}
      />
    </div>
  );
}
