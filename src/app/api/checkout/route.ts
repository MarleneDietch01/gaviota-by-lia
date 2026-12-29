import 'server-only';

import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import type Stripe from 'stripe';
import { getStripeClient } from '@/lib/stripe/client';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { computeShipping, createPendingOrder, validateCheckoutLines } from '@/lib/commerce/checkout';
import { type Cents } from '@/lib/commerce/money';
import { isSameOriginRequest } from '@/lib/security/origin';
import { parseOptionalCheckoutEmail } from '@/lib/validation/checkout';
import { isLocale, type Locale } from '@/lib/i18n';
import { parsePromotionCode, parseCheckoutCode, promotionDiscount } from '@/lib/commerce/promotion';
import { ensureGaviotaCoupon, ensurePercentCoupon } from '@/lib/stripe/promotion';
import { resolveSellerCode } from '@/lib/commerce/seller-code';
import { applyPercentage, cents } from '@/lib/commerce/money';

/**
 * Crea una Checkout Session de Stripe.
 *
 * -----------------------------------------------------------------------------
 * VALIDACIÓN EN SERVIDOR — nada del cliente decide el precio
 * -----------------------------------------------------------------------------
 * El navegador solo envía `slug` + `quantity`. El precio, el nombre y la
 * disponibilidad se validan SIEMPRE en `validateCheckoutLines()` (que lee de
 * la misma fuente de verdad que renderiza el resto del sitio), nunca del
 * cuerpo de la petición. Un cliente que edite el payload para pedir "$0.01"
 * no consigue nada: ese campo se ignora por completo.
 *
 * El pedido se crea con `service_role` porque el comprador puede ser anónimo
 * (sin sesión) y las políticas RLS de `orders` no tienen INSERT para nadie
 * salvo la propia base de datos — es la única vía autorizada.
 * -----------------------------------------------------------------------------
 */
export async function POST(request: NextRequest) {
  // Route Handler, no Server Action: Next no aplica aquí la comprobación de
  // origen automática que sí hace con `'use server'`. Ver el comentario en
  // `lib/security/origin.ts`.
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  }

  // Se resuelve ANTES de escribir nada en la base: si falta la configuración
  // de Stripe, la petición falla aquí y no deja pedidos huérfanos en
  // `pending_payment` sin ninguna sesión de pago detrás.
  let stripe: ReturnType<typeof getStripeClient>;
  try {
    stripe = getStripeClient();
  } catch {
    return NextResponse.json({ error: 'payments_not_configured' }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { lines, lang, customerEmail, promotionCode } = (body ?? {}) as {
    lines?: unknown;
    lang?: unknown;
    customerEmail?: unknown;
    promotionCode?: unknown;
  };

  const locale: Locale = typeof lang === 'string' && isLocale(lang) ? lang : 'es';
  const email = parseOptionalCheckoutEmail(customerEmail);
  // Límite por IP: crear sesiones de Stripe sin límite es una forma barata de
  // agotar la cuota de la cuenta o de martillar la base de datos con pedidos
  // `pending_payment` que nunca se pagan.
  // Va antes de resolver el código de vendedor para que no se puedan adivinar
  // códigos por fuerza bruta.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const allowed = await checkRateLimit(`checkout:${ip}`, 10, 300);
  if (!allowed) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  const promotion = parsePromotionCode(promotionCode);
  let sellerId: string | null = null;
  let sellerCode: string | null = null;
  let sellerDiscountPercent: number | null = null;
  if (!promotion.ok) {
    const checkoutCode = parseCheckoutCode(promotionCode);
    if (!checkoutCode.ok || !checkoutCode.code) {
      return NextResponse.json({ error: 'invalid_promotion_code' }, { status: 400 });
    }
    const earlyAdmin = createAdminSupabaseClient();
    const seller = await resolveSellerCode(earlyAdmin, checkoutCode.code);
    if (!seller) {
      return NextResponse.json({ error: 'invalid_promotion_code' }, { status: 400 });
    }
    sellerId = seller.id;
    sellerCode = seller.code;
    sellerDiscountPercent = seller.discountPercent;
  }

  const validation = await validateCheckoutLines(lines, locale);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error, ...(validation.slugs ? { slugs: validation.slugs } : {}) },
      { status: 400 },
    );
  }

  const { items, subtotal } = validation.result;
  const admin = createAdminSupabaseClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const idempotencyKey = randomUUID();
  let discount: Cents;
  let couponId: string | undefined;
  if (promotion.ok && promotion.code) {
    discount = promotionDiscount(subtotal);
    try { couponId = await ensureGaviotaCoupon(stripe); }
    catch (error) {
      console.error('[checkout] promotion unavailable:', error);
      return NextResponse.json({ error: 'promotion_not_available' }, { status: 503 });
    }
  } else if (sellerDiscountPercent) {
    discount = applyPercentage(subtotal, sellerDiscountPercent * 100);
    try { couponId = await ensurePercentCoupon(stripe, sellerDiscountPercent); }
    catch (error) {
      console.error('[checkout] seller coupon unavailable:', error);
      return NextResponse.json({ error: 'promotion_not_available' }, { status: 503 });
    }
  } else {
    discount = cents(0);
  }

  // Se resuelve ANTES de crear el pedido, igual que la config de Stripe más
  // arriba: si no hay ninguna tarifa configurada (ni en `shipping_rates` ni
  // en `SHIPPING_FLAT_RATE_CENTS`), esto lanza y no queda un pedido huérfano.
  let shipping: Awaited<ReturnType<typeof computeShipping>>;
  try {
    shipping = await computeShipping(admin, subtotal);
  } catch (error) {
    console.error('[checkout] shipping not configured:', error);
    return NextResponse.json({ error: 'shipping_not_configured' }, { status: 503 });
  }

  const pendingOrder = await createPendingOrder(admin, {
    email,
    items,
    subtotal,
    shipping: shipping.shippingCents,
    discount,
    promotionCode: promotion.ok ? promotion.code : null,
    sellerId,
    sellerCode,
    provider: 'stripe',
    idempotencyKey,
    locale,
  });

  if ('error' in pendingOrder) {
    return NextResponse.json({ error: pendingOrder.error }, { status: 500 });
  }

  const { orderId, orderNumber } = pendingOrder;

  // Tienda orientada a EE. UU.: el checkout solo admite direcciones de envío
  // de Estados Unidos. El costo se declara vía `shipping_options` (no como un
  // line item disfrazado de producto) para que Stripe Tax lo trate como
  // envío, no como mercancía, al calcular el impuesto por estado.
  const baseParams: Stripe.Checkout.SessionCreateParams = {
    mode: 'payment',
    ...(couponId ? { discounts: [{ coupon: couponId }] } : {}),
    line_items: items.map((item) => ({
      quantity: item.quantity,
      price_data: {
        currency: 'usd',
        unit_amount: item.unitPrice,
        product_data: {
          name: item.name,
          // Relativa si la foto viene con el sitio; ya absoluta si se subió desde el panel.
          images: [new URL(item.imageUrl, siteUrl).href],
        },
      },
    })),
    ...(email ? { customer_email: email } : {}),
    client_reference_id: orderId,
    metadata: {
      order_id: orderId, order_number: orderNumber,
      ...(promotion.ok && promotion.code ? { promotion_code: promotion.code } : {}),
      ...(sellerId ? { seller_id: sellerId, seller_code: sellerCode! } : {}),
    },
    // Sin esto, el `PaymentIntent` que Stripe crea detrás de la Checkout
    // Session NO hereda los metadatos de la sesión: `payment_intent.succeeded`
    // y `payment_intent.payment_failed` llegarían sin forma de identificar
    // a qué pedido pertenecen.
    payment_intent_data: { metadata: {
      order_id: orderId, order_number: orderNumber, checkout_managed: 'true',
      ...(sellerId ? { seller_id: sellerId } : {}),
    } },
    shipping_address_collection: { allowed_countries: ['US'] },
    // La tienda solo vende y envía en EE. UU. — Adaptive Pricing (activo por
    // defecto a nivel de cuenta en Stripe, no algo que este código haya
    // pedido) convertía el precio a la moneda local de compradoras fuera de
    // EE. UU., lo que además rompía el webhook: `session.amount_total` viene
    // en esa moneda de presentación, no en centavos de USD, y se estaba
    // grabando tal cual en `orders.grand_total`. Desactivarlo aquí cierra los
    // dos problemas — el webhook además verifica la moneda como segunda capa.
    adaptive_pricing: { enabled: false },
    shipping_options: [
      {
        shipping_rate_data: {
          type: 'fixed_amount',
          fixed_amount: { amount: shipping.shippingCents, currency: 'usd' },
          display_name: shipping.freeShippingApplied ? 'Free shipping' : 'Standard shipping',
        },
      },
    ],
    success_url: `${siteUrl}/${locale}/checkout/success?order=${orderNumber}`,
    cancel_url: `${siteUrl}/${locale}/checkout/cancel`,
    // Caducidad de la sesión. Sin esto Stripe usa 24 horas, y durante esas 24
    // horas el pedido se queda en `pending_payment` con el inventario
    // reservado aunque la compradora haya cerrado la pestaña al instante.
    //
    // 31 minutos, no 30: la reserva de `createPendingOrder()` dura 30 (ver
    // `reservation_expires_at`), y Stripe exige que `expires_at` esté AL MENOS
    // 30 minutos por delante — pedir exactamente el mínimo se rechaza en
    // cuanto hay un segundo de diferencia de reloj entre este proceso y
    // Stripe. El minuto extra deja la sesión viva justo hasta después de que
    // la reserva venza, nunca antes.
    //
    // Al vencer, Stripe manda `checkout.session.expired` al webhook, que
    // cancela el pedido y devuelve el stock. Es lo que convierte un carrito
    // abandonado en algo que se limpia solo en media hora en vez de quedarse
    // para siempre.
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
  };

  try {
    let session: Stripe.Checkout.Session;

    try {
      // Stripe Tax calcula el impuesto de venta real según el estado de
      // envío — no se fija ni se estima ninguna tasa aquí. Requiere que la
      // cuenta tenga una dirección fiscal configurada en el Dashboard
      // (Settings -> Tax); mientras no exista, Stripe rechaza la petición.
      session = await stripe.checkout.sessions.create(
        { ...baseParams, automatic_tax: { enabled: true } },
        { idempotencyKey },
      );
    } catch (taxError) {
      const message = taxError instanceof Error ? taxError.message : '';
      if (!message.toLowerCase().includes('tax')) throw taxError;

      // Cae a la sesión sin impuesto automático en vez de bloquear el
      // checkout — clave de idempotencia distinta: Stripe cachea también las
      // respuestas de error bajo la clave original, así que reintentar con la
      // misma habría devuelto el mismo rechazo.
      session = await stripe.checkout.sessions.create(baseParams, {
        idempotencyKey: `${idempotencyKey}-notax`,
      });
    }

    await admin.from('payments').update({ provider_payment_id: session.id }).eq('order_id', orderId);

    return NextResponse.json({ url: session.url });
  } catch {
    // Aquí el pedido YA existe en `pending_payment` y YA tiene inventario
    // reservado: `createPendingOrder()` hace las dos cosas antes de hablar con
    // Stripe. Cancelarlo sin soltar la reserva la deja retenida PARA SIEMPRE —
    // `expire_stale_reservations()` solo recorre pedidos que siguen en
    // `pending_payment`, así que el cron nocturno no vuelve a mirar esta fila
    // nunca, y no hay ningún trigger en `orders` que compense. El síntoma es
    // silencioso y tardío: un producto que se muestra agotado sin que falte
    // una sola unidad física.
    //
    // El UPDATE va condicionado a `pending_payment` por lo mismo que en el
    // webhook: `release_reservation()` RESTA `reserved_quantity`, no es
    // idempotente, y soltar dos veces se come la reserva de otro pedido que
    // tenga la misma variante pendiente. Si la fila ya no está pendiente,
    // alguien se ocupó antes y aquí no hay nada que hacer.
    const { data: cancelled } = await admin
      .from('orders')
      .update({ order_status: 'cancelled', payment_status: 'cancelled' })
      .eq('id', orderId)
      .eq('order_status', 'pending_payment')
      .select('id');

    if (cancelled?.length) {
      await admin
        .from('payments')
        .update({ status: 'cancelled' })
        .eq('order_id', orderId)
        .eq('status', 'pending');

      await admin.rpc('release_reservation', { p_order_id: orderId });
    }

    return NextResponse.json({ error: 'stripe_session_failed' }, { status: 502 });
  }
}
