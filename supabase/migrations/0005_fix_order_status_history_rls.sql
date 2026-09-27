-- ============================================================================
-- 0005_fix_order_status_history_rls.sql
--
-- BUG: a trigger public.log_order_status_change() insere uma linha em
-- public.order_status_history sempre que public.orders muda de status
-- (supabase/migrations/0001_init.sql). Quando essa mudança de status é feita
-- pelo painel admin (cliente do navegador, autenticado com a policy de RLS,
-- não a service role), o INSERT feito pela trigger também passa pela RLS de
-- order_status_history — e só havia uma policy de LEITURA lá
-- ("order_status_history_admin_read"), nenhuma de escrita. Isso fazia o
-- INSERT da trigger falhar, e como trigger roda na mesma transação do UPDATE,
-- a transação inteira era desfeita: o botão "Iniciar preparo" / "Marcar como
-- pronto" etc. parecia não fazer nada (ou dar erro) no painel.
-- ============================================================================

drop policy if exists "order_status_history_admin_insert" on public.order_status_history;
create policy "order_status_history_admin_insert"
  on public.order_status_history for insert
  with check (public.is_admin());
