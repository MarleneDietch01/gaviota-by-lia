# Programa de vendedores

## Qué es

Un vendedor es una persona externa con un código de atribución único.
Cuando una clienta introduce ese código en la bolsa, el pedido queda
atribuido al vendedor y se genera una comisión pendiente tras el pago.

Los vendedores **no** son usuarios del sistema — no tienen cuenta ni acceso
al panel. La administradora los gestiona desde **Admin → Vendedores**.

## Alta de vendedor

Desde `/admin/sellers`:

| Campo | Obligatorio | Reglas |
|-------|-------------|--------|
| Nombre completo | Sí | Texto libre. |
| Código | Sí | 3-32 caracteres (`A-Z`, `0-9`, `_`, `-`). Case-insensitive. `GAVIOTA10` está reservado. |
| Comisión (%) | Sí | Número > 0 y ≤ 100. Se guarda en centésimas: 10 → 1000. |
| Descuento al cliente (%) | No | Si se especifica, la clienta recibe ese descuento además de la atribución. |
| Notas | No | Visibles solo para la administradora. |

## Cómo se atribuye un pedido

1. La clienta escribe el código en el campo "Código de descuento" de la bolsa.
2. Si el código **no** coincide con `GAVIOTA10`, el servidor busca un vendedor
   activo con ese código.
3. Si existe, el pedido se crea con `seller_id` y `seller_code` del vendedor.
4. Si el vendedor tiene `customer_discount_percent`, se aplica ese descuento
   como un cupón de porcentaje en Stripe.
5. Los códigos son **excluyentes**: un código de vendedor reemplaza a `GAVIOTA10`
   y viceversa. Gana el último introducido.

## Cálculo de la comisión

La comisión se calcula **en el servidor** (función SQL `accrue_seller_commission`)
cuando el webhook de Stripe confirma el pago:

```
base = subtotal                              (por defecto)
     | subtotal + envío                      (si commissions.base = 'subtotal_plus_shipping')

comisión = floor(base × commission_rate / 10000)
```

- `commission_rate` se guarda en centésimas de punto: 1000 = 10,00 %.
- El redondeo es **hacia abajo** (floor), igual que el descuento de cupones.
- La comisión es un **snapshot**: si se cambia el porcentaje del vendedor después
  de un pedido, la comisión ya devengada no se altera.
- Idempotencia: `unique(order_id)` impide que dos eventos de Stripe generen
  comisiones duplicadas.

## Reembolsos y disputas

| Evento | Efecto en la comisión |
|--------|----------------------|
| Reembolso total | Se revierte automáticamente (`status = 'reversed'`). |
| Reembolso parcial | Queda marcada como `needs_review` para revisión manual. |
| Disputa abierta | Queda marcada como `needs_review`. |
| Reembolso total tras uno parcial o una disputa | Se revierte automáticamente. |

Una comisión en revisión se resuelve desde el detalle del vendedor: **Mantener**
la devuelve a pendiente (o a pagada, si ya lo estaba) y **Revertir** la anula.
Si ya se había pagado, el detalle muestra aparte ese importe; no se descuenta
del saldo automáticamente.

## Liquidación

Desde `/admin/sellers/[id]`, la administradora puede:

- **Pagar una comisión individual** — cambia su estado a `paid` con la fecha y nota.
- **Pagar todo el saldo pendiente** — marca todas las comisiones `pending` como `paid`.

El pago real se hace fuera del sistema (transferencia, efectivo, etc.).
El panel solo registra que se pagó.

## Configuración

| Clave (`site_settings`) | Valor por defecto | Descripción |
|-------------------------|-------------------|-------------|
| `commissions.base` | `"subtotal"` | Base del cálculo: `subtotal` o `subtotal_plus_shipping`. |

## Panel de administración

- **Lista** (`/admin/sellers`): nombre, código, comisión, descuento, saldo pendiente, estado.
- **Detalle** (`/admin/sellers/[id]`): edición, archivo, liquidación y tabla de comisiones.
- **Pedidos**: la lista y el detalle muestran el código de vendedor, con filtro por vendedor.

## Archivo

Un vendedor archivado:

- Ya no se resuelve al introducir su código (el checkout lo rechaza).
- Conserva su historial de comisiones.
- Se puede reactivar desde el detalle.
