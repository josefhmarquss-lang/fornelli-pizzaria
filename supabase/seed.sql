-- ============================================================================
-- FORNELLI PIZZARIA — dados de EXEMPLO (DEMO)
-- ============================================================================
-- Todos os registros abaixo têm is_demo = true e nomes com o prefixo "[DEMO]"
-- para deixar claro, em qualquer tela, que são dados fictícios de exemplo —
-- e não o cardápio real ou preços confirmados da pizzaria. O administrador
-- deve substituí-los pelo cardápio oficial antes de operar comercialmente.
-- NENHUM preço aqui deve ser considerado real. NÃO foram inventados sabores,
-- preços ou taxas reais da Fornelli — este é só um esqueleto para o
-- administrador editar pelo painel.
-- ============================================================================

insert into public.categories (name, slug, sort_order, is_visible) values
  ('[DEMO] Pizzas salgadas', 'pizzas-salgadas', 1, true),
  ('[DEMO] Pizzas doces', 'pizzas-doces', 2, true),
  ('[DEMO] Combos e promoções', 'combos-promocoes', 3, true),
  ('[DEMO] Bebidas', 'bebidas', 4, true),
  ('[DEMO] Bordas e adicionais', 'bordas-adicionais', 5, true)
on conflict (slug) do nothing;

-- Sabores de exemplo (mencionados como destaque pelos clientes, sem preço confirmado)
insert into public.flavors (name, description, additional_price_cents, category, is_available, sort_order)
values
  ('[DEMO] Camarão com Catupiry', 'Exemplo — substitua pela ficha técnica e preço reais.', 0, 'salgada', true, 1),
  ('[DEMO] Carne de sol na nata com queijo coalho', 'Exemplo — substitua pela ficha técnica e preço reais.', 0, 'salgada', true, 2),
  ('[DEMO] Mussarela', 'Exemplo — sabor tradicional para teste do sistema.', 0, 'salgada', true, 3),
  ('[DEMO] Banana Nevada', 'Pizza doce — exemplo, substitua pelo preço real.', 0, 'doce', true, 4)
on conflict do nothing;

insert into public.crusts (name, price_cents, is_available, sort_order) values
  ('[DEMO] Borda tradicional', 0, true, 1),
  ('[DEMO] Borda recheada com catupiry', 800, true, 2)
on conflict do nothing;

insert into public.extras (name, price_cents, is_available, sort_order) values
  ('[DEMO] Queijo extra', 600, true, 1),
  ('[DEMO] Molho de cenoura', 0, true, 2)
on conflict do nothing;

-- Produto de exemplo: pizza salgada meio-a-meio
with cat as (select id from public.categories where slug = 'pizzas-salgadas' limit 1)
insert into public.products (category_id, name, description, is_pizza, allow_half_and_half, max_flavors_default, is_available, is_featured, is_demo, sort_order)
select cat.id, '[DEMO] Pizza Salgada (exemplo)', 'Produto de demonstração. Substitua pelo cardápio oficial no painel administrativo.', true, true, 2, true, true, true, 1
from cat
on conflict do nothing;

with prod as (select id from public.products where name = '[DEMO] Pizza Salgada (exemplo)' limit 1)
insert into public.product_sizes (product_id, name, price_cents, max_flavors, sort_order)
select prod.id, size_name, price, max_fl, ord
from prod, (values
  ('[DEMO] Média', 4500, 2, 1),
  ('[DEMO] Grande', 5900, 2, 2),
  ('[DEMO] Família', 7200, 3, 3)
) as s(size_name, price, max_fl, ord)
on conflict do nothing;

with prod as (select id from public.products where name = '[DEMO] Pizza Salgada (exemplo)' limit 1),
     fl as (select id from public.flavors where name in (
       '[DEMO] Camarão com Catupiry','[DEMO] Carne de sol na nata com queijo coalho','[DEMO] Mussarela'
     ))
insert into public.product_flavors (product_id, flavor_id)
select prod.id, fl.id from prod, fl
on conflict do nothing;

-- Produto de exemplo: pizza doce
with cat as (select id from public.categories where slug = 'pizzas-doces' limit 1)
insert into public.products (category_id, name, description, is_pizza, allow_half_and_half, max_flavors_default, is_available, is_featured, is_demo, sort_order)
select cat.id, '[DEMO] Pizza Doce (exemplo)', 'Produto de demonstração — ex.: Banana Nevada. Substitua pelo cardápio oficial.', true, false, 1, true, true, true, 1
from cat
on conflict do nothing;

with prod as (select id from public.products where name = '[DEMO] Pizza Doce (exemplo)' limit 1)
insert into public.product_sizes (product_id, name, price_cents, max_flavors, sort_order)
select prod.id, '[DEMO] Única', 4200, 1, 1 from prod
on conflict do nothing;

with prod as (select id from public.products where name = '[DEMO] Pizza Doce (exemplo)' limit 1),
     fl as (select id from public.flavors where name = '[DEMO] Banana Nevada')
insert into public.product_flavors (product_id, flavor_id)
select prod.id, fl.id from prod, fl
on conflict do nothing;

-- Bebida de exemplo (produto simples, sem tamanhos)
with cat as (select id from public.categories where slug = 'bebidas' limit 1)
insert into public.products (category_id, name, description, is_pizza, base_price_cents, is_available, is_demo, sort_order)
select cat.id, '[DEMO] Refrigerante lata (exemplo)', 'Produto de demonstração.', false, 700, true, true, 1
from cat
on conflict do nothing;

-- Bairro de exemplo para taxa de entrega
insert into public.delivery_zones (neighborhood, fee_cents, estimated_minutes, is_active) values
  ('[DEMO] Chã de Bebedouro (exemplo — confirme o valor real)', 500, 30, true)
on conflict do nothing;

-- Cupom de exemplo (inativo por padrão, para não ser usado por engano)
insert into public.coupons (code, discount_type, discount_value, min_order_cents, is_active)
values ('DEMO10', 'percentage', 10, 3000, false)
on conflict (code) do nothing;
