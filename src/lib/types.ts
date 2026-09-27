/**
 * Tipos TypeScript que espelham o schema em supabase/migrations/0001_init.sql.
 *
 * Em produção, o ideal é gerar este arquivo automaticamente com:
 *   npx supabase gen types typescript --project-id SEU_PROJECT_ID > src/lib/types.ts
 * (envolvendo o resultado no formato `Database` abaixo). Os tipos manuais
 * aqui cobrem tudo que o app usa e servem como fallback caso a CLI do
 * Supabase não tenha sido rodada ainda.
 */

export type StoreStatus = 'open' | 'closed' | 'temporarily_unavailable';
export type FulfillmentType = 'delivery' | 'pickup';
export type PaymentMethod = 'pix' | 'credit_card' | 'cash_on_delivery' | 'card_on_delivery';
export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'refunded' | 'cancelled';
export type OrderStatus =
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled';
export type HalfAndHalfRule = 'highest' | 'average' | 'sum';

export interface StoreSettings {
  id: true;
  name: string;
  logo_url: string | null;
  banner_url: string | null;
  description: string;
  phone: string;
  whatsapp: string;
  address_street: string;
  address_neighborhood: string;
  address_city: string;
  address_state: string;
  address_zip: string;
  address_lat: number | null;
  address_lng: number | null;
  rating: number;
  rating_count: number;
  business_hours: BusinessHour[];
  avg_prep_minutes: number;
  avg_delivery_minutes: number;
  min_order_cents: number;
  free_delivery_min_cents: number | null;
  allow_scheduled_orders: boolean;
  cancellation_policy: string | null;
  store_status: StoreStatus;
  payment_methods: Record<PaymentMethod, boolean>;
  half_and_half_price_rule: HalfAndHalfRule;
  updated_at: string;
}

export interface BusinessHour {
  day: number; // 0=domingo ... 6=sábado
  open: string; // "18:00"
  close: string; // "23:30"
  closed: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
  sort_order: number;
  is_visible: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  base_price_cents: number | null;
  promo_price_cents: number | null;
  is_pizza: boolean;
  allow_half_and_half: boolean;
  max_flavors_default: number;
  ingredients: string | null;
  prep_minutes: number | null;
  is_available: boolean;
  is_featured: boolean;
  is_demo: boolean;
  is_archived: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ProductSize {
  id: string;
  product_id: string;
  name: string;
  price_cents: number;
  promo_price_cents: number | null;
  max_flavors: number;
  sort_order: number;
  is_available: boolean;
}

export interface Flavor {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  additional_price_cents: number;
  category: string | null;
  is_available: boolean;
  sort_order: number;
}

export interface Crust {
  id: string;
  name: string;
  price_cents: number;
  is_available: boolean;
  sort_order: number;
}

export interface Extra {
  id: string;
  name: string;
  price_cents: number;
  is_available: boolean;
  sort_order: number;
}

export interface DeliveryZone {
  id: string;
  neighborhood: string;
  fee_cents: number;
  estimated_minutes: number | null;
  is_active: boolean;
}

export interface Coupon {
  id: string;
  code: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  min_order_cents: number;
  max_uses: number | null;
  uses_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  applies_to_category_ids: string[];
  applies_to_product_ids: string[];
  created_at: string;
}

export interface Order {
  id: string;
  display_number: number;
  tracking_token: string;
  customer_name: string;
  customer_phone: string;
  fulfillment_type: FulfillmentType;
  address_zip: string | null;
  address_street: string | null;
  address_number: string | null;
  address_neighborhood: string | null;
  address_complement: string | null;
  address_reference: string | null;
  subtotal_cents: number;
  delivery_fee_cents: number;
  discount_cents: number;
  total_cents: number;
  coupon_id: string | null;
  coupon_code: string | null;
  notes: string | null;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_provider: string | null;
  payment_provider_reference: string | null;
  status: OrderStatus;
  is_demo: boolean;
  scheduled_for: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  size_name_snapshot: string | null;
  quantity: number;
  unit_price_cents: number;
  total_price_cents: number;
  flavors_snapshot: { name: string; additional_price_cents: number }[];
  crust_snapshot: { name: string; price_cents: number } | null;
  extras_snapshot: { name: string; price_cents: number }[];
  removed_ingredients_snapshot: string[];
  notes: string | null;
}

export interface OrderStatusHistoryRow {
  id: string;
  order_id: string;
  status: OrderStatus;
  changed_by: string | null;
  created_at: string;
}

export interface Admin {
  user_id: string;
  full_name: string | null;
  role: 'owner' | 'manager' | 'staff';
  created_at: string;
}

// Estrutura mínima "Database" para tipar o client do @supabase/supabase-js.
// Não é exaustiva coluna-a-coluna (usamos os tipos acima nas queries),
// mas evita perder o autocomplete de nomes de tabela.
export interface Database {
  public: {
    Tables: {
      store_settings: {
        Row: StoreSettings;
        Insert: Partial<StoreSettings>;
        Update: Partial<StoreSettings>;
        Relationships: [];
      };
      admins: { Row: Admin; Insert: Partial<Admin>; Update: Partial<Admin>; Relationships: [] };
      categories: { Row: Category; Insert: Partial<Category>; Update: Partial<Category>; Relationships: [] };
      products: { Row: Product; Insert: Partial<Product>; Update: Partial<Product>; Relationships: [] };
      product_sizes: {
        Row: ProductSize;
        Insert: Partial<ProductSize>;
        Update: Partial<ProductSize>;
        Relationships: [];
      };
      flavors: { Row: Flavor; Insert: Partial<Flavor>; Update: Partial<Flavor>; Relationships: [] };
      product_flavors: {
        Row: { product_id: string; flavor_id: string };
        Insert: { product_id: string; flavor_id: string };
        Update: { product_id?: string; flavor_id?: string };
        Relationships: [];
      };
      crusts: { Row: Crust; Insert: Partial<Crust>; Update: Partial<Crust>; Relationships: [] };
      extras: { Row: Extra; Insert: Partial<Extra>; Update: Partial<Extra>; Relationships: [] };
      product_removable_ingredients: {
        Row: { id: string; product_id: string; name: string };
        Insert: { id?: string; product_id: string; name: string };
        Update: { name?: string };
        Relationships: [];
      };
      delivery_zones: {
        Row: DeliveryZone;
        Insert: Partial<DeliveryZone>;
        Update: Partial<DeliveryZone>;
        Relationships: [];
      };
      coupons: { Row: Coupon; Insert: Partial<Coupon>; Update: Partial<Coupon>; Relationships: [] };
      orders: { Row: Order; Insert: Partial<Order>; Update: Partial<Order>; Relationships: [] };
      order_items: {
        Row: OrderItem;
        Insert: Partial<OrderItem>;
        Update: Partial<OrderItem>;
        Relationships: [];
      };
      order_status_history: {
        Row: OrderStatusHistoryRow;
        Insert: Partial<OrderStatusHistoryRow>;
        Update: Partial<OrderStatusHistoryRow>;
        Relationships: [];
      };
      payment_events: {
        Row: {
          id: string;
          order_id: string | null;
          provider: string;
          provider_event_id: string | null;
          event_type: string | null;
          raw_payload: unknown;
          processed_at: string;
        };
        Insert: Record<string, unknown>;
        Update: Record<string, unknown>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      increment_coupon_uses: {
        Args: { coupon_id_input: string };
        Returns: void;
      };
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
    };
  };
}
