-- =============================================================================
-- updated_at automático en vendedores y comisiones
-- =============================================================================
-- Mismo trigger que el resto de tablas (20260803120017_triggers.sql).
-- =============================================================================
create trigger sellers_set_updated_at
  before update on sellers
  for each row execute function set_updated_at();

create trigger seller_commissions_set_updated_at
  before update on seller_commissions
  for each row execute function set_updated_at();
