import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Order, OrderItem, OrderStatus, OrderStatusHistoryRow } from '@/lib/types';

export interface OrderTrackingView {
  displayNumber: number;
  status: OrderStatus;
  paymentStatus: Order['payment_status'];
  paymentMethod: Order['payment_method'];
  fulfillmentType: Order['fulfillment_type'];
  totalCents: number;
  createdAt: string;
  items: Pick<
    OrderItem,
    'product_name_snapshot' | 'size_name_snapshot' | 'quantity' | 'total_price_cents' | 'flavors_snapshot'
  >[];
  history: Pick<OrderStatusHistoryRow, 'status' | 'created_at'>[];
}

/**
 * Busca um pedido pelo token seguro de acompanhamento (UUID não sequencial).
 * Usa a service role porque não existe policy pública de leitura em
 * public.orders (ver migrations 0002_rls.sql) — isso é proposital, para que
 * ninguém consiga listar ou adivinhar pedidos de outros clientes trocando um
 * ID numérico na URL. O único jeito de "entrar" aqui é possuir o token exato.
 */
export async function getOrderByTrackingToken(token: string): Promise<OrderTrackingView | null> {
  // Validação simples de formato UUID evita bater no banco com lixo.
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(token)) return null;

  const supabase = createAdminClient();

  const { data: order, error } = await supabase
    .from('orders')
    .select(
      'id, display_number, status, payment_status, payment_method, fulfillment_type, total_cents, created_at'
    )
    .eq('tracking_token', token)
    .maybeSingle();

  if (error || !order) return null;

  const [{ data: items }, { data: history }] = await Promise.all([
    supabase
      .from('order_items')
      .select('product_name_snapshot, size_name_snapshot, quantity, total_price_cents, flavors_snapshot')
      .eq('order_id', order.id),
    supabase
      .from('order_status_history')
      .select('status, created_at')
      .eq('order_id', order.id)
      .order('created_at', { ascending: true }),
  ]);

  return {
    displayNumber: order.display_number,
    status: order.status as OrderStatus,
    paymentStatus: order.payment_status,
    paymentMethod: order.payment_method,
    fulfillmentType: order.fulfillment_type,
    totalCents: order.total_cents,
    createdAt: order.created_at,
    items: items ?? [],
    history: history ?? [],
  };
}
