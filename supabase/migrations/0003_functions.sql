-- ============================================================================
-- FORNELLI PIZZARIA — Migration 0003: funções auxiliares
-- ============================================================================

-- Incrementa o contador de usos de um cupom de forma atômica (evita corrida
-- entre pedidos simultâneos usando o mesmo código). Chamada pela rota
-- POST /api/orders logo após confirmar que o cupom era válido.
create or replace function public.increment_coupon_uses(coupon_id_input uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.coupons set uses_count = uses_count + 1 where id = coupon_id_input;
$$;

revoke all on function public.increment_coupon_uses(uuid) from public;
grant execute on function public.increment_coupon_uses(uuid) to service_role;
