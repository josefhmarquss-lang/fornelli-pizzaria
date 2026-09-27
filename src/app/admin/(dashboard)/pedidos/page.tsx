import { createServerSupabaseClient } from '@/lib/supabase/server';
import OrdersBoard, { type AdminOrder } from '@/components/admin/OrdersBoard';
import type { OrderItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ACTIVE_STATUSES = ['awaiting_confirmation', 'confirmed', 'preparing', 'ready', 'out_for_delivery'];

export default async function AdminOrdersPage() {
  const supabase = createServerSupabaseClient();

  const { data: orders, error } = await supabase
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    return <p className="text-red-400">Erro ao carregar pedidos: {error.message}</p>;
  }

  const orderIds = (orders ?? []).map((o) => o.id);
  const { data: items } =
    orderIds.length > 0
      ? await supabase.from('order_items').select('*').in('order_id', orderIds)
      : { data: [] as OrderItem[] };

  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const item of (items ?? []) as OrderItem[]) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }

  const enriched: AdminOrder[] = (orders ?? []).map((o) => ({ ...o, items: itemsByOrder.get(o.id) ?? [] }));

  return (
    <div>
      <h1 className="mb-6 font-display text-2xl font-bold">Pedidos</h1>
      <OrdersBoard initialOrders={enriched} activeStatuses={ACTIVE_STATUSES as AdminOrder['status'][]} />
    </div>
  );
}
