'use client';

import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { ProductImage } from '@/components/media/site-image';
import type { Product } from '@/lib/catalog/products';
import { cents, formatMoney, type Cents } from '@/lib/commerce/money';
import {
  getBag,
  getFavorites,
  markCheckoutStarted,
  removeFromBag,
  setBagQuantity,
  subscribeBag,
  subscribeFavorites,
  toggleFavorite,
} from '@/lib/commerce/bag';
import { localizedHref, pick, type Locale } from '@/lib/i18n';
import { checkoutSummaryNote } from '@/lib/content/payment-methods';
import { GAVIOTA_PROMOTION, parseCheckoutCode, promotionDiscount } from '@/lib/commerce/promotion';
import { getSavedPromotion, savePromotion, subscribePromotion } from '@/lib/commerce/promotion-storage';

const EMPTY_BAG: readonly { slug: string; quantity: number }[] = [];
const EMPTY_FAVORITES: readonly string[] = [];

export function SavedList({
  kind,
  products,
  locale,
  freeShippingThresholdCents = null,
  shippingRateCents = null,
}: {
  kind: 'cart' | 'wishlist';
  products: readonly Product[];
  locale: Locale;
  freeShippingThresholdCents?: Cents | null;
  /**
   * Tarifa plana de EE. UU. leída de `shipping_rates` en el servidor, la
   * misma que aplica `computeShipping` al crear la sesión de Stripe. `null`
   * en la lista de favoritos, que no tiene resumen de compra.
   */
  shippingRateCents?: Cents | null;
}) {
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const savedPromotion = useSyncExternalStore(subscribePromotion, getSavedPromotion, () => null);
  const [promotionDraft, setPromotionDraft] = useState<string | null>(null);
  const promotionInput = promotionDraft ?? savedPromotion ?? '';
  const appliedCode = promotionDraft === null ? savedPromotion : null;
  const [promotionError, setPromotionError] = useState(false);

  const bagCount = useSyncExternalStore(
    subscribeBag,
    () => getBag().reduce((n, item) => n + item.quantity, 0),
    () => 0,
  );
  const favoriteCount = useSyncExternalStore(subscribeFavorites, () => getFavorites().length, () => 0);

  // `getBag()`/`getFavorites()` leen localStorage directamente: llamarlas sin
  // más en el render también se ejecuta en la pasada de hidratación, cuando el
  // cliente ya tiene `window` pero el HTML que debe reconciliar es el vacío que
  // pintó el servidor. `hydrated` fuerza esa primera pasada de cliente a
  // devolver `false` (igual que `getServerSnapshot`), así que `bag`/`favorites`
  // solo leen el store real después de que React confirma la hidratación.
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  // bagCount/favoriteCount no se leen dentro del closure, pero deben disparar
  // la recomputación cuando la bolsa/favoritos cambian.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bag = useMemo(() => (hydrated ? getBag() : EMPTY_BAG), [hydrated, bagCount]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const favorites = useMemo(() => (hydrated ? getFavorites() : EMPTY_FAVORITES), [hydrated, favoriteCount]);

  const lines =
    kind === 'cart'
      ? bag.flatMap((line) => {
          const product = products.find((item) => item.slug === line.slug);
          return product ? [{ product, quantity: line.quantity }] : [];
        })
      : favorites.flatMap((slug) => {
          const product = products.find((item) => item.slug === slug);
          return product ? [{ product, quantity: 1 }] : [];
        });

  async function handleCheckout() {
    setCheckoutError(null);
    const promotion = parseCheckoutCode(promotionInput);
    if (!promotion.ok) {
      setPromotionError(true);
      return;
    }
    savePromotion(promotion.code);
    setPromotionDraft(null);
    setCheckoutPending(true);

    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang: locale,
          promotionCode: promotion.code,
          lines: bag.map((line) => ({ slug: line.slug, quantity: line.quantity })),
        }),
      });

      const data = (await response.json()) as { url?: string; error?: string };

      if (!response.ok || !data.url) {
        throw new Error(data.error ?? 'checkout_failed');
      }

      // Antes de salir del sitio: al volver, la página de éxito sabrá qué
      // retirar de la bolsa.
      markCheckoutStarted(bag.map((line) => line.slug));
      window.location.href = data.url;
    } catch (error) {
      setCheckoutPending(false);
      setCheckoutError(
        error instanceof Error && ['invalid_promotion_code', 'promotion_not_available'].includes(error.message)
          ? pick(locale, 'We could not apply your promotional code. Try again or remove it to continue without the discount.', 'No pudimos aplicar tu código promocional. Inténtalo de nuevo o quítalo para continuar sin el descuento.')
          : pick(
          locale,
          "Something went wrong starting checkout. Please try again.",
          'Algo falló al iniciar el pago. Inténtalo de nuevo.',
        ),
      );
    }
  }

  if (!lines.length) {
    return (
      <div className="rounded-sm border border-line bg-white-warm p-8 text-center">
        <p className="text-lead">
          {pick(
            locale,
            kind === 'cart' ? 'Your bag is empty.' : 'You have no favorites yet.',
            kind === 'cart' ? 'Tu bolsa está vacía.' : 'Aún no tienes favoritos.',
          )}
        </p>
        <Link
          className="mt-6 inline-flex min-h-11 items-center rounded-xs bg-champagne px-6 text-sm font-semibold text-ink hover:bg-gold"
          href={localizedHref(locale, '/shop')}
        >
          {pick(locale, 'Explore products', 'Explorar productos')}
        </Link>
      </div>
    );
  }

  const subtotal = lines.reduce((total, line) => total + Number(line.product.price) * line.quantity, 0);
  const discount = appliedCode === GAVIOTA_PROMOTION.code ? promotionDiscount(cents(subtotal)) : cents(0);

  /**
   * Espejo exacto de `computeShipping()` (lib/commerce/checkout.ts), con la
   * tarifa que llega del servidor desde la misma fila de `shipping_rates`.
   *
   * El umbral se compara contra el subtotal ANTES del descuento, igual que en
   * /api/checkout: ahí `computeShipping(admin, subtotal)` recibe el subtotal
   * de `validateCheckoutLines`, y el cupón se aplica después, por separado.
   * Compararlo contra el subtotal ya descontado prometería aquí un envío
   * gratis que Stripe luego cobraría.
   */
  const shippingEstimate =
    shippingRateCents === null
      ? null
      : freeShippingThresholdCents !== null && subtotal >= freeShippingThresholdCents
        ? cents(0)
        : shippingRateCents;
  // Un producto puede agotarse mientras ya estaba en la bolsa (localStorage
  // persiste entre visitas). `validateCheckoutLines` ya lo rechazaría en
  // servidor, pero avisar aquí evita el viaje redondo a un checkout que
  // fallará y deja claro qué línea hay que quitar.
  const hasOutOfStockLine = kind === 'cart' && lines.some(({ product, quantity }) => !product.inStock || (product.stockAvailable !== null && product.stockAvailable < quantity));

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <ul className="divide-y divide-line rounded-sm border border-line bg-white-warm px-5">
        {lines.map(({ product, quantity }) => (
          <li key={product.slug} className="grid grid-cols-[auto_1fr] items-start gap-4 py-5 sm:grid-cols-[auto_1fr_auto]">
            {/* El mismo packshot del catálogo, en un tile cuadrado con el fondo
                propio del producto: la bolsa se reconoce de un vistazo y la
                relación de aspecto es idéntica en todas las líneas. Decorativa
                (alt vacío, fuera del orden de tabulación) porque el enlace del
                nombre, justo al lado, lleva al mismo sitio. */}
            <Link
              aria-hidden="true"
              tabIndex={-1}
              className="block size-20 shrink-0 overflow-hidden rounded-xs sm:size-24"
              href={localizedHref(locale, `/products/${product.slug}`)}
              style={{ backgroundColor: product.imageBackground }}
            >
              <ProductImage
                src={product.image}
                alt=""
                width={product.imageWidth}
                height={product.imageHeight}
                sizes="96px"
                quality={75}
              />
            </Link>
            <div>
              <Link
                className="font-semibold hover:text-gold-deep"
                href={localizedHref(locale, `/products/${product.slug}`)}
              >
                {product.name}
              </Link>
              <p className="mt-1 text-sm text-body">
                {product.sizeLabel ? `${product.sizeLabel} · ` : ''}{formatMoney(product.price, 'USD', locale === 'es' ? 'es-US' : 'en-US')}
              </p>
              {kind === 'cart' ? (
                <p className="mt-2 text-sm font-semibold text-ink">
                  {pick(locale, 'Item total', 'Total del producto')}: {' '}
                  {formatMoney(cents(Number(product.price) * quantity), 'USD', locale === 'es' ? 'es-US' : 'en-US')}
                </p>
              ) : null}
              {kind === 'cart' && product.inStock && quantity >= Math.min(99, product.stockAvailable ?? 99) ? (
                <p className="mt-1 text-xs text-body">
                  {pick(locale, 'Maximum quantity reached.', 'Alcanzaste la cantidad máxima.')}
                </p>
              ) : null}
              {kind === 'cart' && (!product.inStock || (product.stockAvailable !== null && product.stockAvailable < quantity)) ? (
                <p className="mt-1 text-sm font-semibold text-danger">
                  {pick(locale, 'Out of stock', 'Agotado')}
                </p>
              ) : null}
            </div>
            {kind === 'cart' ? (
              <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1">
                <button
                  className="size-11 rounded-xs border border-line-strong transition-colors hover:bg-ivory disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label={pick(locale, `Decrease ${product.name}`, `Reducir ${product.name}`)}
                  disabled={quantity <= 1}
                  onClick={() => setBagQuantity(product.slug, quantity - 1)}
                >
                  −
                </button>
                <span className="min-w-6 text-center tabular">{quantity}</span>
                <button
                  className="size-11 rounded-xs border border-line-strong transition-colors hover:bg-ivory disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label={pick(locale, `Increase ${product.name}`, `Aumentar ${product.name}`)}
                  disabled={!product.inStock || quantity >= Math.min(99, product.stockAvailable ?? 99)}
                  onClick={() => setBagQuantity(product.slug, quantity + 1)}
                >
                  +
                </button>
                <button className="min-h-11 px-2 text-sm underline" onClick={() => removeFromBag(product.slug)}>
                  {pick(locale, 'Remove', 'Quitar')}
                </button>
              </div>
            ) : (
              <button className="col-span-2 min-h-11 justify-self-end px-3 text-sm underline sm:col-span-1" onClick={() => toggleFavorite(product.slug)}>
                {pick(locale, 'Remove', 'Quitar')}
              </button>
            )}
          </li>
        ))}
      </ul>

      {kind === 'cart' ? (
        <aside className="h-fit rounded-sm bg-powder p-6">
          <h2 className="font-display text-2xl">{pick(locale, 'Summary', 'Resumen')}</h2>
          <form className="mt-5" onSubmit={(event) => {
            event.preventDefault();
            const promotion = parseCheckoutCode(promotionInput);
            setPromotionError(!promotion.ok);
            savePromotion(promotion.ok ? promotion.code : null);
            if (promotion.ok) setPromotionDraft(null);
            setCheckoutError(null);
          }}>
            <label htmlFor="promotion-code" className="text-sm font-medium">
              {pick(locale, 'Promotional code', 'Código promocional')}
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="promotion-code"
                name="promotionCode"
                value={promotionInput}
                onChange={(event) => {
                  setPromotionDraft(event.target.value);
                  savePromotion(null);
                  setPromotionError(false);
                  setCheckoutError(null);
                }}
                maxLength={64}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                disabled={checkoutPending}
                aria-invalid={promotionError}
                aria-describedby="promotion-status"
                className="min-h-11 min-w-0 flex-1 rounded-xs border border-line bg-white-warm px-3 text-sm uppercase"
              />
              <button type="submit" disabled={checkoutPending || !promotionInput.trim()} className="min-h-11 rounded-xs border border-line-strong px-3 text-sm font-semibold disabled:opacity-55">
                {pick(locale, 'Apply', 'Aplicar')}
              </button>
            </div>
            <div id="promotion-status" aria-live="polite" className="mt-2 text-sm">
              {promotionError ? <p className="text-danger">{pick(locale, 'This code is not valid. Check it or remove it to continue.', 'Este código no es válido. Revísalo o quítalo para continuar.')}</p> : null}
              {appliedCode === GAVIOTA_PROMOTION.code ? (
                <p>
                  {pick(locale, `${appliedCode}: 10% off products.`, `${appliedCode}: 10% de descuento en productos.`)}{' '}
                  <button type="button" disabled={checkoutPending} className="min-h-11 underline" onClick={() => {
                    savePromotion(null); setPromotionDraft(null); setPromotionError(false); setCheckoutError(null);
                  }}>{pick(locale, 'Remove', 'Quitar')}</button>
                </p>
              ) : appliedCode ? (
                <p>
                  {pick(locale, 'We will check this code at payment.', 'Validaremos este código al pagar.')}{' '}
                  <button type="button" disabled={checkoutPending} className="min-h-11 underline" onClick={() => {
                    savePromotion(null); setPromotionDraft(null); setPromotionError(false); setCheckoutError(null);
                  }}>{pick(locale, 'Remove', 'Quitar')}</button>
                </p>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-body">
              {pick(locale, 'One code per order — a new code replaces the previous one.', 'Un código por pedido: uno nuevo reemplaza al anterior.')}
            </p>
          </form>
          <p className="mt-5 flex justify-between">
            <span>{pick(locale, 'Estimated subtotal', 'Subtotal estimado')}</span>
            <strong>{formatMoney(cents(subtotal), 'USD', locale === 'es' ? 'es-US' : 'en-US')}</strong>
          </p>
          {appliedCode ? (
            <div aria-live="polite" className="mt-3 space-y-3 text-sm">
              <p className="flex justify-between gap-2">
                <span>{pick(locale, 'Discount', 'Descuento')} ({appliedCode})</span>
                <strong>-{formatMoney(discount, 'USD', locale === 'es' ? 'es-US' : 'en-US')}</strong>
              </p>
              <p className="flex justify-between gap-2 border-t border-line pt-3">
                <span>{pick(locale, 'Products after discount', 'Productos con descuento')}</span>
                <strong>{formatMoney(cents(subtotal - discount), 'USD', locale === 'es' ? 'es-US' : 'en-US')}</strong>
              </p>
            </div>
          ) : null}

          {freeShippingThresholdCents !== null ? (
            <p className="mt-3 text-sm font-medium text-gold-ink">
              {subtotal >= freeShippingThresholdCents
                ? pick(locale, "You've unlocked free shipping.", 'Desbloqueaste el envío gratis.')
                : pick(
                    locale,
                    `You're ${formatMoney(cents(freeShippingThresholdCents - subtotal), 'USD', 'en-US')} away from free shipping.`,
                    `Te faltan ${formatMoney(cents(freeShippingThresholdCents - subtotal), 'USD', 'es-US')} para el envío gratis.`,
                  )}
            </p>
          ) : null}

          {/* El envío deja de ser una incógnita hasta el checkout. La política
              publicada ya declara la tarifa ($14, gratis desde $100), así que
              ocultarla aquí no protegía de nada: solo dejaba a quien compra
              calculando de cabeza hasta la pantalla de pago. Se muestra como
              estimación —el impuesto sigue dependiendo del estado de envío,
              que Stripe Tax calcula con la dirección real— y por eso el total
              se llama "estimado", no "total". */}
          {shippingEstimate !== null ? (
            <div className="mt-3 space-y-3 border-t border-line pt-3 text-sm">
              <p className="flex justify-between gap-2">
                <span>{pick(locale, 'Estimated shipping (U.S.)', 'Envío estimado (EE. UU.)')}</span>
                <strong>
                  {shippingEstimate === 0
                    ? pick(locale, 'Free', 'Gratis')
                    : formatMoney(shippingEstimate, 'USD', locale === 'es' ? 'es-US' : 'en-US')}
                </strong>
              </p>
              <p className="flex justify-between gap-2 text-base">
                <span className="font-semibold text-ink">
                  {pick(locale, 'Estimated total', 'Total estimado')}
                </span>
                <strong className="text-ink">
                  {formatMoney(
                    cents(subtotal - discount + shippingEstimate),
                    'USD',
                    locale === 'es' ? 'es-US' : 'en-US',
                  )}
                </strong>
              </p>
            </div>
          ) : null}

          {/* El texto sale de `lib/content/payment-methods.ts`: estaba repetido
              aquí en dos variantes y se quedó atrás respecto a lo que Stripe
              tiene activo de verdad. Ver la nota de ese archivo. */}
          <p className="mt-4 text-xs leading-relaxed text-body">
            {checkoutSummaryNote(locale, shippingEstimate !== null)}
          </p>

          {hasOutOfStockLine ? (
            <p role="alert" className="mt-4 text-sm font-medium text-danger">
              {pick(
                locale,
                'Check the available quantities. Reduce the quantity or remove unavailable items to continue.',
                'Revisa las cantidades disponibles. Reduce la cantidad o quita los productos agotados para continuar.',
              )}
            </p>
          ) : null}

          {checkoutError ? (
            <p role="alert" className="mt-4 text-sm font-medium text-danger">
              {checkoutError}
            </p>
          ) : null}

          <button
            type="button"
            onClick={handleCheckout}
            disabled={checkoutPending || hasOutOfStockLine}
            className="mt-6 min-h-12 w-full rounded-xs bg-champagne px-5 text-sm font-semibold text-ink transition-colors hover:bg-gold disabled:pointer-events-none disabled:opacity-55"
          >
            {checkoutPending
              ? pick(locale, 'Starting checkout…', 'Iniciando el pago…')
              : pick(locale, 'Checkout', 'Ir a pagar')}
          </button>
        </aside>
      ) : null}
    </div>
  );
}
