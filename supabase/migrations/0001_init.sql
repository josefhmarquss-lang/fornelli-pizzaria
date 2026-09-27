-- ============================================================================
-- FORNELLI PIZZARIA — Migration 0001: schema inicial
-- ============================================================================
-- Convenções:
--   * Todo valor monetário é armazenado em CENTAVOS (integer) para evitar
--     problemas de arredondamento com float.
--   * "public.admins" controla quem tem acesso ao painel administrativo.
--     Um usuário normal do Supabase Auth só vira admin se tiver uma linha
--     correspondente aqui (ver seção 7 do prompt / README "criar admin").
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. CONFIGURAÇÕES DA LOJA (singleton)
-- ----------------------------------------------------------------------------
create table if not exists public.store_settings (
  id boolean primary key default true constraint single_row check (id),
  name text not null default 'Fornelli Pizzaria',
  logo_url text,
  banner_url text,
  description text not null default 'Pizzaria especializada em pizzas salgadas e doces, com opções de sabores tradicionais e especiais.',
  phone text not null default '5582996104833',
  whatsapp text not null default '5582996104833',
  address_street text not null default 'R. Dr. Oswaldo Cruz, 739',
  address_neighborhood text not null default 'Chã de Bebedouro',
  address_city text not null default 'Maceió',
  address_state text not null default 'AL',
  address_zip text not null default '57018-630',
  address_lat numeric,
  address_lng numeric,
  rating numeric(2,1) not null default 5.0,
  rating_count integer not null default 10,
  -- horários de funcionamento por dia da semana (0=domingo ... 6=sábado)
  -- formato: [{"day":0,"open":"18:00","close":"23:00","closed":false}, ...]
  business_hours jsonb not null default '[]'::jsonb,
  avg_prep_minutes integer not null default 40,
  avg_delivery_minutes integer not null default 25,
  min_order_cents integer not null default 0,
  free_delivery_min_cents integer, -- null = sem frete grátis configurado
  allow_scheduled_orders boolean not null default false,
  cancellation_policy text,
  store_status text not null default 'open' check (store_status in ('open','closed','temporarily_unavailable')),
  payment_methods jsonb not null default '{"pix": true, "credit_card": false, "cash_on_delivery": true, "card_on_delivery": true}'::jsonb,
  half_and_half_price_rule text not null default 'highest' check (half_and_half_price_rule in ('highest','average','sum')),
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id) values (true) on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 2. ADMINISTRADORES
-- ----------------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'owner' check (role in ('owner','manager','staff')),
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. CATEGORIAS
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  image_url text,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. PRODUTOS
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  description text,
  image_url text,
  -- Para produtos "simples" (bebidas, bordas avulsas etc.) sem tamanhos.
  base_price_cents integer,
  promo_price_cents integer,
  is_pizza boolean not null default false,
  allow_half_and_half boolean not null default false,
  max_flavors_default integer not null default 1,
  ingredients text,
  prep_minutes integer,
  is_available boolean not null default true, -- esgotado/pausado manualmente
  is_featured boolean not null default false,
  is_demo boolean not null default false, -- dado de exemplo, deve ser claramente identificado na UI
  is_archived boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category on public.products(category_id);

-- Tamanhos disponíveis por produto (para pizzas, principalmente).
create table if not exists public.product_sizes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null, -- ex.: "Média", "Grande", "Família"
  price_cents integer not null,
  promo_price_cents integer,
  max_flavors integer not null default 1, -- quantos sabores essa tamanho permite (meio a meio, 1/3 etc.)
  sort_order integer not null default 0,
  is_available boolean not null default true
);

create index if not exists idx_product_sizes_product on public.product_sizes(product_id);

-- Sabores disponíveis (para pizzas meio-a-meio, cada "sabor" referencia outro produto pizza,
-- ou pode ser um sabor "avulso" cadastrado diretamente).
create table if not exists public.flavors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  image_url text,
  additional_price_cents integer not null default 0, -- acréscimo sobre o preço base do tamanho
  category text, -- "salgada" | "doce" (livre, configurável)
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- Quais sabores estão liberados para qual produto (pizza) — regra de disponibilidade por produto.
create table if not exists public.product_flavors (
  product_id uuid not null references public.products(id) on delete cascade,
  flavor_id uuid not null references public.flavors(id) on delete cascade,
  primary key (product_id, flavor_id)
);

-- Bordas
create table if not exists public.crusts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price_cents integer not null default 0,
  is_available boolean not null default true,
  sort_order integer not null default 0
);

-- Adicionais (ingredientes extras)
create table if not exists public.extras (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price_cents integer not null default 0,
  is_available boolean not null default true,
  sort_order integer not null default 0
);

-- Ingredientes removíveis por produto (ex.: "sem cebola"), sem custo.
create table if not exists public.product_removable_ingredients (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null
);

-- ----------------------------------------------------------------------------
-- 5. ENTREGA — bairros/áreas atendidas e taxas
-- ----------------------------------------------------------------------------
create table if not exists public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  neighborhood text not null,
  fee_cents integer not null default 0,
  estimated_minutes integer,
  is_active boolean not null default true
);

-- ----------------------------------------------------------------------------
-- 6. CUPONS
-- ----------------------------------------------------------------------------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percentage','fixed')),
  discount_value integer not null, -- percentual (0-100) OU centavos, conforme discount_type
  min_order_cents integer not null default 0,
  max_uses integer, -- null = ilimitado
  uses_count integer not null default 0,
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  applies_to_category_ids uuid[] not null default '{}',
  applies_to_product_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. PEDIDOS
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  -- número curto e amigável para exibir ao cliente/cozinha (não usar como segredo)
  display_number bigint generated always as identity,
  -- identificador seguro e não sequencial para a página pública de acompanhamento
  tracking_token uuid not null default gen_random_uuid(),
  customer_name text not null,
  customer_phone text not null,
  fulfillment_type text not null check (fulfillment_type in ('delivery','pickup')),
  address_zip text,
  address_street text,
  address_number text,
  address_neighborhood text,
  address_complement text,
  address_reference text,
  subtotal_cents integer not null,
  delivery_fee_cents integer not null default 0,
  discount_cents integer not null default 0,
  total_cents integer not null,
  coupon_id uuid references public.coupons(id),
  coupon_code text,
  notes text,
  payment_method text not null check (payment_method in ('pix','credit_card','cash_on_delivery','card_on_delivery')),
  payment_status text not null default 'pending' check (payment_status in ('pending','approved','rejected','expired','refunded','cancelled')),
  payment_provider text, -- ex.: 'mercadopago'
  payment_provider_reference text, -- id da preferência/pagamento no provedor
  status text not null default 'awaiting_confirmation' check (status in (
    'awaiting_confirmation','confirmed','preparing','ready','out_for_delivery','completed','cancelled'
  )),
  is_demo boolean not null default false,
  scheduled_for timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_tracking_token on public.orders(tracking_token);
create index if not exists idx_orders_status on public.orders(status);
create index if not exists idx_orders_created_at on public.orders(created_at desc);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- Itens do pedido. Guardam uma "fotografia" (snapshot) do produto e preços
-- no momento da compra, para nunca serem afetados por alterações futuras
-- no cardápio (exigência explícita do projeto).
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  size_name_snapshot text,
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null,
  total_price_cents integer not null,
  -- sabores (para meio a meio, guarda até N), borda, adicionais e observações
  flavors_snapshot jsonb not null default '[]'::jsonb,
  crust_snapshot jsonb,
  extras_snapshot jsonb not null default '[]'::jsonb,
  removed_ingredients_snapshot jsonb not null default '[]'::jsonb,
  notes text
);

create index if not exists idx_order_items_order on public.order_items(order_id);

-- Log de eventos de pagamento (para depuração de webhooks e idempotência).
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete cascade,
  provider text not null,
  provider_event_id text, -- id único do evento/notificação do provedor, usado p/ idempotência
  event_type text,
  raw_payload jsonb,
  processed_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

-- ----------------------------------------------------------------------------
-- Triggers utilitários
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

drop trigger if exists trg_settings_updated_at on public.store_settings;
create trigger trg_settings_updated_at before update on public.store_settings
  for each row execute function public.set_updated_at();

-- Registra automaticamente o histórico de status sempre que um pedido muda de status.
create or replace function public.log_order_status_change()
returns trigger language plpgsql as $$
begin
  if (tg_op = 'INSERT') or (old.status is distinct from new.status) then
    insert into public.order_status_history (order_id, status, changed_by)
    values (new.id, new.status, auth.uid());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_status_history on public.orders;
create trigger trg_orders_status_history after insert or update of status on public.orders
  for each row execute function public.log_order_status_change();
