-- ============================================================================
-- FORNELLI PIZZARIA — Migration 0002: Row Level Security (RLS)
-- ============================================================================
-- Princípios:
--  * Cardápio (categorias, produtos, tamanhos, sabores, bordas, adicionais):
--    leitura pública (para o cardápio funcionar sem login), escrita somente admin.
--  * Pedidos: criação pública só através da rota de servidor (service role),
--    NUNCA diretamente do navegador — por isso não existe policy de INSERT
--    para o papel "anon" em public.orders. Leitura pública é restrita ao
--    acompanhamento por tracking_token (ver policy específica) usando a
--    service role a partir da API route, mantendo o token fora da URL do banco.
--  * Administração de pedidos/config: somente usuários presentes em
--    public.admins.
-- ============================================================================

alter table public.store_settings enable row level security;
alter table public.admins enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_sizes enable row level security;
alter table public.flavors enable row level security;
alter table public.product_flavors enable row level security;
alter table public.crusts enable row level security;
alter table public.extras enable row level security;
alter table public.product_removable_ingredients enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payment_events enable row level security;

-- Função auxiliar: o usuário autenticado atual é um admin?
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.admins a where a.user_id = auth.uid()
  );
$$;

-- ----------------------------------------------------------------------------
-- Leitura pública do cardápio e configurações (necessário para o site funcionar
-- sem autenticação), escrita restrita a admins.
-- ----------------------------------------------------------------------------
create policy "settings_public_read" on public.store_settings
  for select using (true);
create policy "settings_admin_write" on public.store_settings
  for all using (public.is_admin()) with check (public.is_admin());

create policy "categories_public_read" on public.categories
  for select using (is_visible = true or public.is_admin());
create policy "categories_admin_write" on public.categories
  for insert with check (public.is_admin());
create policy "categories_admin_update" on public.categories
  for update using (public.is_admin()) with check (public.is_admin());
create policy "categories_admin_delete" on public.categories
  for delete using (public.is_admin());

create policy "products_public_read" on public.products
  for select using ((is_archived = false) or public.is_admin());
create policy "products_admin_write" on public.products
  for insert with check (public.is_admin());
create policy "products_admin_update" on public.products
  for update using (public.is_admin()) with check (public.is_admin());
create policy "products_admin_delete" on public.products
  for delete using (public.is_admin());

create policy "product_sizes_public_read" on public.product_sizes for select using (true);
create policy "product_sizes_admin_write" on public.product_sizes for insert with check (public.is_admin());
create policy "product_sizes_admin_update" on public.product_sizes for update using (public.is_admin()) with check (public.is_admin());
create policy "product_sizes_admin_delete" on public.product_sizes for delete using (public.is_admin());

create policy "flavors_public_read" on public.flavors for select using (true);
create policy "flavors_admin_write" on public.flavors for insert with check (public.is_admin());
create policy "flavors_admin_update" on public.flavors for update using (public.is_admin()) with check (public.is_admin());
create policy "flavors_admin_delete" on public.flavors for delete using (public.is_admin());

create policy "product_flavors_public_read" on public.product_flavors for select using (true);
create policy "product_flavors_admin_write" on public.product_flavors for insert with check (public.is_admin());
create policy "product_flavors_admin_delete" on public.product_flavors for delete using (public.is_admin());

create policy "crusts_public_read" on public.crusts for select using (true);
create policy "crusts_admin_write" on public.crusts for insert with check (public.is_admin());
create policy "crusts_admin_update" on public.crusts for update using (public.is_admin()) with check (public.is_admin());
create policy "crusts_admin_delete" on public.crusts for delete using (public.is_admin());

create policy "extras_public_read" on public.extras for select using (true);
create policy "extras_admin_write" on public.extras for insert with check (public.is_admin());
create policy "extras_admin_update" on public.extras for update using (public.is_admin()) with check (public.is_admin());
create policy "extras_admin_delete" on public.extras for delete using (public.is_admin());

create policy "removable_ing_public_read" on public.product_removable_ingredients for select using (true);
create policy "removable_ing_admin_write" on public.product_removable_ingredients for insert with check (public.is_admin());
create policy "removable_ing_admin_delete" on public.product_removable_ingredients for delete using (public.is_admin());

create policy "delivery_zones_public_read" on public.delivery_zones for select using (is_active = true or public.is_admin());
create policy "delivery_zones_admin_write" on public.delivery_zones for insert with check (public.is_admin());
create policy "delivery_zones_admin_update" on public.delivery_zones for update using (public.is_admin()) with check (public.is_admin());
create policy "delivery_zones_admin_delete" on public.delivery_zones for delete using (public.is_admin());

-- Cupons: nunca listamos publicamente (para não vazar códigos). A validação
-- de cupom acontece pela API route (server-side, service role). Admin gerencia normalmente.
create policy "coupons_admin_all" on public.coupons
  for all using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- admins: só o próprio admin pode se ver; gestão de quem é admin é feita
-- via service role (scripts/create-admin.ts ou painel avançado), nunca pelo
-- cliente autenticado comum, para impedir auto-promoção.
-- ----------------------------------------------------------------------------
create policy "admins_self_read" on public.admins
  for select using (auth.uid() = user_id or public.is_admin());

-- ----------------------------------------------------------------------------
-- Pedidos: NENHUMA policy pública de insert/select/update é criada para
-- public.orders / public.order_items. Isso é intencional:
--   - A criação de pedidos passa pela rota /api/orders, que usa a
--     service role key (bypassa RLS) DEPOIS de validar preços e disponibilidade
--     no servidor.
--   - A consulta de acompanhamento também passa por uma rota de servidor
--     que usa a service role key e filtra por tracking_token, então o
--     cliente nunca lê a tabela diretamente e não pode adivinhar outro pedido
--     trocando um ID sequencial na URL.
--   - Administração (listar, atualizar status) é feita com o usuário logado
--     do Supabase, restrita a admins.
-- ----------------------------------------------------------------------------
create policy "orders_admin_read" on public.orders
  for select using (public.is_admin());
create policy "orders_admin_update" on public.orders
  for update using (public.is_admin()) with check (public.is_admin());

create policy "order_items_admin_read" on public.order_items
  for select using (public.is_admin());

create policy "order_status_history_admin_read" on public.order_status_history
  for select using (public.is_admin());
-- INSERT também é necessário: a trigger public.log_order_status_change()
-- (0001_init.sql) grava aqui sempre que public.orders muda de status, e essa
-- trigger roda com o mesmo papel de quem fez o UPDATE — sem esta policy, uma
-- mudança de status feita pelo painel (não pela service role) falha inteira.
create policy "order_status_history_admin_insert" on public.order_status_history
  for insert with check (public.is_admin());

create policy "payment_events_admin_read" on public.payment_events
  for select using (public.is_admin());

-- ----------------------------------------------------------------------------
-- Realtime: habilita a publicação para as tabelas que o painel administrativo
-- precisa observar em tempo real.
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_items'
  ) then
    alter publication supabase_realtime add table public.order_items;
  end if;
end $$;
