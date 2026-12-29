# Programa de vendedores con comisión — Fase 1

**Fecha:** 2026-12-21
**Cotización:** COT-GBL-2026-001
**Rama:** `feature/seller-commissions`
**Estado:** plan aprobado por la propietaria del proyecto el 2026-12-21.

---

## Intención

La admin da de alta vendedores desde `/admin`, cada uno con su porcentaje de
comisión y un código de descuento personal y único. Un pedido hecho con ese
código queda atribuido a su vendedor. El panel muestra cuánto se le debe a cada
uno y permite marcar cada pago como realizado.

En esta fase los vendedores **no inician sesión**: no son usuarios del sistema,
son registros que administra la dueña. Y la dueña **paga por fuera** — no hay
payouts automáticos de Stripe ni transferencias desde la aplicación.

## Objetivos

- Alta, edición y archivado de vendedores desde el panel, en una sección
  "Vendedores" propia, separada de "Equipo".
- Un código único por vendedor, válido en el checkout.
- Atribución fiable del pedido al vendedor, resistente a reintentos de webhook.
- Reporte de comisión pendiente por vendedor, con registro de pagos hechos.

## No objetivos

- Acceso de vendedores a la aplicación (login, panel propio, su propio informe).
- Payouts automáticos, Stripe Connect o cualquier movimiento real de dinero.
- Jerarquías de vendedores, comisiones por niveles o recomendaciones.
- Comisión por línea de producto o por categoría.

## Anti objetivos

Lo que convertiría esto en un fracaso aunque funcione:

- **Pagar dos veces la misma comisión.** El webhook de Stripe entrega el mismo
  efecto por dos caminos (`checkout.session.completed` y
  `payment_intent.succeeded`) y reintenta ante cualquier 500. Una comisión
  duplicada es dinero real que sale de la caja.
- **Que cambiar el porcentaje de un vendedor reescriba lo ya devengado.** Las
  comisiones pasadas son contabilidad, no configuración.
- **Pagar comisión sobre un pedido reembolsado sin que nadie se entere.**
- **Alterar los precios de la tienda al desplegar.** Con los valores por
  defecto, un código de vendedor sólo atribuye; no descuenta nada.

## Restricciones

Del estado actual del código, verificado el 2026-12-21:

1. `coupons` y `coupon_redemptions` existen en la base de datos pero **ningún
   código de la aplicación las usa**. Además `coupons` tiene
   `check (discount_value > 0)`, así que no admite un código de sólo
   atribución. No se reutilizan.
2. El descuento actual está cableado: `GAVIOTA10` es una constante en
   `src/lib/commerce/promotion.ts`, aplicada con el cupón fijo
   `gaviota10-products-v1` de `src/lib/stripe/promotion.ts`.
3. `orders` no tiene columna para el código. Hoy se escribe como texto libre en
   `internal_notes` (`src/lib/commerce/checkout.ts`).
4. `parsePromotionCode()` lo importa un componente de cliente
   (`src/components/commerce/saved-list.tsx`, con `'use client'`): no puede
   consultar la base de datos.
5. **Stripe Checkout admite un solo cupón por sesión**, y la bolsa tiene un
   único campo de código.
6. `finalizeCheckoutSession()` se ejecuta hasta dos veces por pedido.
7. Next.js 16.3.0. Server Actions con `requireAdmin()` al inicio de cada una, y
   `revalidatePath()` al terminar.

## Aproximaciones consideradas

### A. Reutilizar `coupons` + `coupon_redemptions`, añadiendo `seller_id`

Aprovecha tablas que ya existen con su RLS y su formato de código.
**Descartada:** `check (discount_value > 0)` impide el caso por defecto (código
sin descuento), y habría que migrar el camino de `GAVIOTA10` a esas tablas en
la misma entrega, tocando las 29+ pruebas que dependen de él. Dos cambios
arriesgados a la vez.

### B. Vendedores como `profiles` con un rol nuevo `seller`

Encaja si algún día los vendedores entran al panel.
**Descartada para Fase 1:** `profiles` cuelga de `auth.users`, así que cada alta
exigiría crear una cuenta de autenticación para alguien que no va a iniciar
sesión. Añade el trigger de roles, políticas y un rol al enum `user_role` sin
que nada lo use todavía. Si en una fase posterior los vendedores acceden, se
enlaza `sellers.profile_id` entonces.

### C. Tablas propias `sellers` + `seller_commissions`, con el camino de `GAVIOTA10` intacto *(elegida)*

Dos tablas nuevas, dos columnas en `orders`, y la resolución del código de
vendedor como un **segundo intento** después de que `parsePromotionCode()`
rechace el valor. `GAVIOTA10` sigue exactamente igual.

**Por qué:** es la única que permite desplegar la Fase 1 sin alterar ningún
precio ni tocar el camino de promoción existente, y la única que admite el caso
por defecto de atribución sin descuento. Cuesta una tabla más que A.

## Decisiones tomadas

| # | Decisión |
|---|---|
| 1 | Código de vendedor y `GAVIOTA10` son **excluyentes**: gana el último introducido, y la bolsa lo indica claramente. |
| 2 | `markCommissionPaid` y `markSellerBalancePaid` usan `requireAdmin()`, no `requireSuperAdmin()`: la admin es quien paga. |
| 3 | `charge.dispute.created` también marca la comisión como `needs_review`. |
| 4 | Por defecto `commissions.base = "subtotal"` y `customer_discount_percent = NULL`. |

## Pendiente de confirmar con la clienta

Ambos se cambian sin tocar código ni desplegar:

| Tema | Dónde | Valor por defecto |
|---|---|---|
| Base de la comisión | `site_settings` → `commissions.base` | `subtotal` |
| Descuento al cliente y cuánto | `sellers.customer_discount_percent` | `NULL` (sin descuento) |

## Diseño

### Base de datos

Migración `supabase/migrations/20261221120000_seller_commissions.sql`, aditiva.

**`sellers`** — sin enlace con `auth.users`. `code` es `citext` (quien lo teclea
desde el móvil no distingue mayúsculas) con el mismo formato que
`coupons.code`. `commission_rate` en centésimas de punto, como
`coupons.discount_value`: 1000 = 10,00 %. Los vendedores se archivan vía
`status`, nunca se borran.

**`orders`** gana `seller_id` (FK, `on delete set null`) y `seller_code`
(copia desnormalizada, para que un pedido histórico siga siendo legible aunque
el código cambie — mismo criterio que `order_items.product_name`).

**`seller_commissions`** guarda *snapshots* de `base_kind`, `base_amount` y
`commission_rate` en el momento del cobro, con
`constraint seller_commissions_one_per_order unique (order_id)`. Esa
restricción es la garantía de idempotencia, verificada por el motor, no por
JavaScript. `seller_id` va con `on delete restrict`.

Estados: `pending`, `paid`, `reversed`, `needs_review`.

**RLS**, patrón de `back_in_stock_requests` (la migración más reciente):
política única `for all to authenticated using (is_admin()) with check
(is_admin())` en ambas tablas, y `grant` explícito a `authenticated,
service_role` — las tablas nuevas no las cubre el `all tables` de
`20260828130000`. Sin `grant` a `anon`.

**Funciones `security definer`**, sólo `service_role`, siguiendo a
`commit_inventory_sale`:

- `accrue_seller_commission(p_order_id uuid)` — toma `for update` sobre el
  pedido, resuelve la base desde `site_settings`, calcula con redondeo hacia
  abajo (igual que `applyPercentage()`) e inserta con
  `on conflict (order_id) do nothing`.
- `reverse_seller_commission(p_order_id uuid, p_full boolean)`.

### Validación del código en el checkout

En `src/app/api/checkout/route.ts`, en servidor, después de
`validateCheckoutLines()` y antes de `createPendingOrder()`.

Módulo nuevo `src/lib/commerce/seller-code.ts` con `import 'server-only'` y
`resolveSellerCode(admin, code)`. El flujo:

1. `parsePromotionCode()` devuelve `GAVIOTA10` → todo sigue como hoy.
2. Devuelve `invalid_promotion_code` → se intenta `resolveSellerCode()` antes
   de responder 400.
3. Coincide con un vendedor activo → se fijan `seller_id`/`seller_code`, y el
   descuento sale de `customer_discount_percent` (cero si es `NULL`).
4. No coincide con nada → 400 `invalid_promotion_code`.

**Consecuencia en la bolsa:** `parsePromotionCode` corre también en cliente y
hoy rechaza todo lo que no sea `GAVIOTA10`, así que un código de vendedor no
llegaría al servidor. Se relaja a validación de **forma** (3–32 caracteres,
alfanumérico); el cliente sólo estima descuento para `GAVIOTA10` y para
cualquier otro muestra que se valida al pagar. El servidor sigue decidiendo.

### Paso a Stripe

`seller_id` y `seller_code` se añaden a `metadata` de la sesión y `seller_id` a
`payment_intent_data.metadata`. Pero **la fuente de verdad es
`orders.seller_id`**, escrita antes de hablar con Stripe: los metadatos son para
trazabilidad en el Dashboard, y el webhook no depende de ellos.

Si el vendedor da descuento, `ensureGaviotaCoupon()` se generaliza a
`ensurePercentCoupon(stripe, percent)` con id `gbl-percent-<n>-v1`. Con
descuento cero no se manda `discounts`.

### Cálculo de la comisión

En `finalizeCheckoutSession()`, después del `update` de `orders` y junto a
`commit_inventory_sale()`: ahí `grand_total`, `discount_total` y `tax_total` ya
son los definitivos que confirmó Stripe tras aplicar Stripe Tax.

```ts
await admin.rpc('accrue_seller_commission', { p_order_id: orderId });
```

### Reembolsos y disputas

En el `case 'charge.refunded'` existente:

- **Total, comisión `pending`** → `reversed`.
- **Total, comisión ya `paid`** → `reversed` conservando `paid_at`; el reporte
  la muestra aparte como pagada sobre pedido reembolsado. El dinero ya salió:
  borrar el rastro sería mentirle a la admin. Ella decide si lo descuenta del
  siguiente pago.
- **Parcial** → `needs_review`. `charge.refunded` no dice qué líneas se
  devolvieron; recalcular sería inventar un número.

En `charge.dispute.created` → `needs_review` (decisión 3). El webhook sigue sin
tocar el estado del pedido en una disputa, como hasta ahora.

### Panel

Nuevos:

| Archivo | Qué hace |
|---|---|
| `src/app/admin/(dashboard)/sellers/page.tsx` | Lista con código, porcentaje y **saldo pendiente**. Es el reporte. |
| `src/app/admin/(dashboard)/sellers/actions.ts` | `createSeller`, `updateSeller`, `archiveSeller`, `markCommissionPaid`, `markSellerBalancePaid` |
| `src/app/admin/(dashboard)/sellers/seller-form.tsx` | `'use client'` + `useFormStatus`, calcado de `team/role-form.tsx` |
| `src/app/admin/(dashboard)/sellers/[id]/page.tsx` | Detalle: pedidos atribuidos, comisiones fila a fila, marcar pagada |

Tocados: `admin-nav.tsx` (entrada "Vendedores" tras "Equipo"), `orders/page.tsx`
(columna y filtro), `orders/[id]/page.tsx` (vendedor del pedido),
`api/checkout/route.ts`, `api/webhooks/stripe/route.ts`,
`lib/commerce/checkout.ts`, `lib/commerce/promotion.ts`,
`lib/stripe/promotion.ts`, `components/commerce/saved-list.tsx`,
`types/database.types.ts` (regenerado).

Estilo del panel tal cual está: páginas densas de un archivo, etiquetas en
español, `requireAdmin()` al inicio de **cada** Server Action (una Server Action
es un endpoint HTTP invocable: proteger sólo el layout deja las acciones
abiertas), `revalidatePath()` al terminar, `confirm()` en cliente para lo
irreversible.

## Validación

Recorrido local con Stripe en modo test: alta de vendedor, compra con su código,
comprobación de `orders.seller_id` y de una única fila en `seller_commissions`.
Reenvío del evento (`stripe events resend`) para confirmar que no duplica.
Reembolso total y parcial. Sesión abandonada sin comisión. Regresión de
`GAVIOTA10`.

Automático: `tests/unit/seller-code.test.ts`,
`tests/unit/seller-commission-webhook.test.ts` (siguiendo
`promotion-webhook.test.ts`), `supabase/tests/07_seller_commissions.test.sql`
para RLS e idempotencia. `npm run verify` y `npm run db:verify`.

Playwright sobre `/admin/sellers` a 390 px y 1440 px, con `localhost` (nunca
`127.0.0.1`: los chunks de Next dan 403 y la página no hidrata) y reintentando
los estilos computados porque el CSS de `next dev` llega tarde.

## Lo que queda al criterio de quien implemente

- Nombres exactos de columnas auxiliares y textos de interfaz en español.
- Diseño visual de la tabla de comisiones, dentro del sistema de tokens.
- Si el saldo pendiente se calcula con una vista SQL o agregando en la página.

## Bloqueo conocido al abrir esta rama

`.env.local` apunta al Supabase de **producción**
(`jabiqnxzsgbhopqnpoiq.supabase.co`) y en esta máquina no hay Docker, así que no
existe stack local. Las pruebas locales del apartado anterior no pueden
ejecutarse con seguridad hasta resolverlo. Ver el aviso entregado el 2026-12-21.
