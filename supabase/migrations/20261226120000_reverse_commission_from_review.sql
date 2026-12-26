-- =============================================================================
-- Un reembolso total revierte también las comisiones en revisión
-- =============================================================================
-- La versión anterior solo actuaba sobre 'pending' y 'paid': un reembolso
-- parcial (o una disputa) seguido de uno total dejaba la comisión atascada en
-- 'needs_review'. `paid_at` se conserva: si ya se pagó, el rastro importa.
-- =============================================================================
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
       and status in ('pending', 'paid', 'needs_review');
  else
    update seller_commissions
       set status = 'needs_review',
           review_reason = 'Reembolso parcial o disputa: requiere revisión manual',
           updated_at = now()
     where order_id = p_order_id
       and status in ('pending', 'paid');
  end if;
end;
$$;

revoke execute on function reverse_seller_commission(uuid, boolean) from public, anon, authenticated;
grant execute on function reverse_seller_commission(uuid, boolean) to service_role;
