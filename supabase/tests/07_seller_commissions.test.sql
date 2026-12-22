-- =============================================================================
-- 07_seller_commissions.test.sql — Migration 20261221120000
-- =============================================================================
-- Covers: sellers table, seller_commissions table, RLS policies, idempotent
-- accrual, snapshot isolation, reserved-code rejection.
-- =============================================================================
begin;

create extension if not exists pgtap with schema extensions;

select plan(13);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
\set seller_id  'cc000001-0000-4000-8000-000000000001'
\set order_id   'dd000001-0000-4000-8000-000000000001'
\set order2_id  'dd000002-0000-4000-8000-000000000002'

-- Seller
insert into sellers (id, full_name, code, commission_rate, status)
values (:'seller_id', 'Ana Vega', 'ANA-VEGA', 1500, 'active');

-- Order attributed to seller, already paid
insert into orders (id, customer_email, subtotal, grand_total, payment_status,
                    order_status, seller_id, seller_code)
values (:'order_id', 'buyer@test.com', 10000, 10000, 'paid',
        'confirmed', :'seller_id', 'ANA-VEGA');

-- Order without seller
insert into orders (id, customer_email, subtotal, grand_total, payment_status,
                    order_status)
values (:'order2_id', 'other@test.com', 5000, 5000, 'paid', 'confirmed');

-- ---------------------------------------------------------------------------
-- 1. anon cannot read sellers
-- ---------------------------------------------------------------------------
set local role anon;

select throws_ok(
  $$ select * from sellers $$,
  '42501', null,
  'anon cannot read sellers');

reset role;

-- ---------------------------------------------------------------------------
-- 2. anon cannot read seller_commissions
-- ---------------------------------------------------------------------------
set local role anon;

select throws_ok(
  $$ select * from seller_commissions $$,
  '42501', null,
  'anon cannot read seller_commissions');

reset role;

-- ---------------------------------------------------------------------------
-- 3. authenticated non-admin cannot read sellers
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select count(*)::int from sellers),
  0,
  'authenticated non-admin sees zero sellers (RLS blocks)');

reset role;

-- ---------------------------------------------------------------------------
-- 4. authenticated non-admin cannot read seller_commissions
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select count(*)::int from seller_commissions),
  0,
  'authenticated non-admin sees zero commissions (RLS blocks)');

reset role;

-- ---------------------------------------------------------------------------
-- 5. admin can read sellers
-- ---------------------------------------------------------------------------
-- Use an admin user (from seed data: 44444444... is super_admin)
select set_config('request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select count(*)::int from sellers where id = :'seller_id'),
  1,
  'admin can read sellers');

reset role;

-- ---------------------------------------------------------------------------
-- 6. accrue_seller_commission creates one commission row
-- ---------------------------------------------------------------------------
select is(
  accrue_seller_commission(:'order_id'),
  (select id from seller_commissions where order_id = :'order_id'),
  'accrue_seller_commission returns the new commission id');

-- ---------------------------------------------------------------------------
-- 7. Second call is idempotent (returns null, no duplicate)
-- ---------------------------------------------------------------------------
select is(
  accrue_seller_commission(:'order_id'),
  null::uuid,
  'second accrue for same order returns null (idempotent)');

select is(
  (select count(*)::int from seller_commissions where order_id = :'order_id'),
  1,
  'still exactly one commission row for the order');

-- ---------------------------------------------------------------------------
-- 8. Commission rate is a snapshot
-- ---------------------------------------------------------------------------
-- Change the seller's rate AFTER accrual
update sellers set commission_rate = 2000 where id = :'seller_id';

select is(
  (select commission_rate from seller_commissions where order_id = :'order_id'),
  1500,
  'commission_rate is a snapshot: changing seller rate does not alter accrued row');

-- ---------------------------------------------------------------------------
-- 9. Order without seller_id produces no commission
-- ---------------------------------------------------------------------------
select is(
  accrue_seller_commission(:'order2_id'),
  null::uuid,
  'order without seller_id produces no commission');

select is(
  (select count(*)::int from seller_commissions where order_id = :'order2_id'),
  0,
  'no commission row exists for order without seller');

-- ---------------------------------------------------------------------------
-- 10. Reserved code GAVIOTA10 is rejected
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into sellers (full_name, code, commission_rate)
     values ('Reserved', 'GAVIOTA10', 1000) $$,
  '23514', null,
  'sellers_code_not_reserved rejects GAVIOTA10');

-- ---------------------------------------------------------------------------
-- 11. Commission amount rounds down
-- ---------------------------------------------------------------------------
select is(
  (select commission_amount from seller_commissions where order_id = :'order_id'),
  1500::bigint,
  'commission = floor(10000 * 1500 / 10000) = 1500 (rounds down)');

select * from finish();
rollback;
