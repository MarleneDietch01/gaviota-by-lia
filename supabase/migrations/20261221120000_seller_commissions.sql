-- =============================================================================
-- Seller commissions — Phase 1
-- =============================================================================
--
-- Two new tables (sellers, seller_commissions) and two columns on orders.
-- A seller code entered at checkout attributes the order; the commission is
-- accrued by the webhook after payment confirmation, with idempotency
-- guaranteed by unique(order_id) in the engine, not JavaScript.
--
-- Additive migration: does not alter or delete existing rows.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- sellers
-- ---------------------------------------------------------------------------
create table sellers (
  id                        uuid primary key default gen_random_uuid(),
  full_name                 text not null,
  code                      extensions.citext not null unique,
  commission_rate           int not null
                              check (commission_rate > 0 and commission_rate <= 10000),
  customer_discount_percent int
                              check (customer_discount_percent > 0
                                     and customer_discount_percent <= 50),
  status                    entity_status not null default 'active',
  notes                     text,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),

  constraint sellers_code_format
    check (code ~ '^[A-Za-z0-9_-]{3,32}$'),
  constraint sellers_code_not_reserved
    check (code <> 'GAVIOTA10')
);

comment on table sellers is
  'Vendedores con código de atribución y porcentaje de comisión. No son usuarios del sistema.';
comment on column sellers.commission_rate is
  'Centésimas de punto: 1000 = 10,00 %. Mismo formato que coupons.discount_value.';
comment on column sellers.customer_discount_percent is
  'Descuento al cliente. NULL = sin descuento (solo atribución).';

-- ---------------------------------------------------------------------------
-- orders: two new columns
-- ---------------------------------------------------------------------------
alter table orders
  add column seller_id   uuid references sellers (id) on delete set null,
  add column seller_code extensions.citext;

comment on column orders.seller_id is
  'Vendedor que atribuyó el pedido. SET NULL si se elimina el vendedor.';
comment on column orders.seller_code is
  'Copia desnormalizada del código usado, legible aunque el código cambie.';

-- ---------------------------------------------------------------------------
-- seller_commissions
-- ---------------------------------------------------------------------------
create table seller_commissions (
  id                uuid primary key default gen_random_uuid(),
  seller_id         uuid not null references sellers (id) on delete restrict,
  order_id          uuid not null references orders (id) on delete cascade,
  base_kind         text not null
                      check (base_kind in ('subtotal', 'subtotal_plus_shipping')),
  base_amount       bigint not null check (base_amount >= 0),
  commission_rate   int not null check (commission_rate > 0 and commission_rate <= 10000),
  commission_amount bigint not null check (commission_amount >= 0),
  status            text not null default 'pending'
                      check (status in ('pending', 'paid', 'reversed', 'needs_review')),
  review_reason     text,
  paid_at           timestamptz,
  paid_by           uuid references profiles (id) on delete set null,
  payment_note      text,
  reversed_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint seller_commissions_one_per_order unique (order_id)
);

comment on table seller_commissions is
  'Snapshots de comisión por pedido. unique(order_id) garantiza idempotencia.';
comment on column seller_commissions.commission_rate is
  'Snapshot del porcentaje vigente al acreditar. No se altera si el vendedor cambia después.';

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index sellers_active_idx
  on sellers (status)
  where status = 'active';

create index seller_commissions_seller_status_idx
  on seller_commissions (seller_id, status);

create index orders_seller_idx
  on orders (seller_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
alter table sellers enable row level security;
alter table seller_commissions enable row level security;

create policy sellers_admin_all on sellers
  for all to authenticated
  using (is_admin()) with check (is_admin());

create policy seller_commissions_admin_all on seller_commissions
  for all to authenticated
  using (is_admin()) with check (is_admin());

grant select, insert, update, delete on sellers to authenticated, service_role;
grant select, insert, update, delete on seller_commissions to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- accrue_seller_commission(p_order_id uuid) → uuid | null
-- ---------------------------------------------------------------------------
-- Locks the order row first (serializes concurrent webhook events), then
-- inserts with ON CONFLICT DO NOTHING (final idempotency gate).
-- ---------------------------------------------------------------------------
create or replace function accrue_seller_commission(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order      record;
  v_seller     record;
  v_base_kind  text;
  v_base       bigint;
  v_amount     bigint;
  v_id         uuid;
begin
  select o.id, o.seller_id, o.payment_status, o.subtotal, o.shipping_total
    into v_order
    from orders o
   where o.id = p_order_id
     for update;

  if not found then return null; end if;
  if v_order.seller_id is null then return null; end if;
  if v_order.payment_status <> 'paid' then return null; end if;

  select s.commission_rate
    into v_seller
    from sellers s
   where s.id = v_order.seller_id;

  if not found then return null; end if;

  select coalesce(ss.setting_value #>> '{}', 'subtotal')
    into v_base_kind
    from site_settings ss
   where ss.setting_key = 'commissions.base';

  if v_base_kind is null then
    v_base_kind := 'subtotal';
  end if;

  v_base := case v_base_kind
              when 'subtotal_plus_shipping'
                then v_order.subtotal + v_order.shipping_total
              else v_order.subtotal
            end;

  v_amount := floor(v_base * v_seller.commission_rate / 10000.0);

  insert into seller_commissions
    (seller_id, order_id, base_kind, base_amount, commission_rate, commission_amount)
  values
    (v_order.seller_id, p_order_id, v_base_kind, v_base,
     v_seller.commission_rate, v_amount)
  on conflict (order_id) do nothing
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- reverse_seller_commission(p_order_id uuid, p_full boolean) → void
-- ---------------------------------------------------------------------------
create or replace function reverse_seller_commission(p_order_id uuid, p_full boolean)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_full then
    update seller_commissions
       set status = 'reversed',
           reversed_at = now(),
           updated_at = now()
     where order_id = p_order_id
       and status in ('pending', 'paid');
  else
    update seller_commissions
       set status = 'needs_review',
           review_reason = 'Partial refund or dispute — manual review required',
           updated_at = now()
     where order_id = p_order_id
       and status in ('pending', 'paid');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execution grants (following 20260828130000)
-- ---------------------------------------------------------------------------
revoke execute on function accrue_seller_commission(uuid)          from public, anon, authenticated;
revoke execute on function reverse_seller_commission(uuid, boolean) from public, anon, authenticated;

grant execute on function accrue_seller_commission(uuid)           to service_role;
grant execute on function reverse_seller_commission(uuid, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- site_settings seed
-- ---------------------------------------------------------------------------
insert into site_settings (setting_key, setting_value, description)
values ('commissions.base', '"subtotal"'::jsonb,
        'Base para el cálculo de comisiones de vendedor: subtotal o subtotal_plus_shipping')
on conflict (setting_key) do nothing;
