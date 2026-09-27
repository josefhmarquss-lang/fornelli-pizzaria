'use client';

import { formatCentsToBRL } from '@/lib/pricing';
import type { OrderItem, OrderStatus } from '@/lib/types';
import { OrderStatusBadge, PaymentStatusBadge } from './StatusBadge';
import type { AdminOrder } from './OrdersBoard';

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  awaiting_confirmation: 'confirmed',
  confirmed: 'preparing',
  preparing: 'ready',
  ready: 'out_for_delivery',
  out_for_delivery: 'completed',
};

const NEXT_STATUS_LABEL: Partial<Record<OrderStatus, string>> = {
  awaiting_confirmation: 'Confirmar pedido',
  confirmed: 'Iniciar preparo',
  preparing: 'Marcar como pronto',
  ready: 'Saiu para entrega',
  out_for_delivery: 'Concluir pedido',
};

export default function OrderCard({
  order,
  onChangeStatus,
  onPrint,
}: {
  order: AdminOrder;
  onChangeStatus: (orderId: string, status: OrderStatus) => void;
  onPrint: (order: AdminOrder) => void;
}) {
  const nextStatus = NEXT_STATUS[order.status];

  const isFinal = order.status === 'cancelled' || order.status === 'completed';

  return (
    <div className="overflow-hidden rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface shadow-card">
      {/* Cabeçalho */}
      <div className="border-b border-brand-goldSoft/10 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-display font-bold text-brand-cream">
              #{order.display_number} · {order.customer_name}
            </p>
            <p className="text-xs text-brand-muted">
              {new Date(order.created_at).toLocaleString('pt-BR')} ·{' '}
              {order.fulfillment_type === 'delivery' ? 'Entrega' : 'Retirada'}
            </p>
          </div>
          <span className="shrink-0 font-display text-lg font-bold text-brand-gold">
            {formatCentsToBRL(order.total_cents)}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <OrderStatusBadge status={order.status} />
          <PaymentStatusBadge status={order.payment_status} />
        </div>
      </div>

      {/* Itens e endereço */}
      <div className="space-y-2 p-4 text-sm text-brand-muted">
        <ul className="space-y-1">
          {order.items.map((item: OrderItem) => (
            <li key={item.id}>
              {item.quantity}x {item.product_name_snapshot}
              {item.size_name_snapshot ? ` (${item.size_name_snapshot})` : ''}
              {item.flavors_snapshot.length > 0 && (
                <span> — {item.flavors_snapshot.map((f) => f.name).join(' / ')}</span>
              )}
            </li>
          ))}
        </ul>

        {order.fulfillment_type === 'delivery' && (
          <p className="text-xs">
            {order.address_street}, {order.address_number} — {order.address_neighborhood}
            {order.address_complement ? ` (${order.address_complement})` : ''}
          </p>
        )}
        <p className="text-xs">Telefone: {order.customer_phone}</p>
      </div>

      {/* Ações */}
      <div className="space-y-2 border-t border-brand-goldSoft/10 bg-black/10 p-4">
        {nextStatus && (
          <button
            onClick={() => onChangeStatus(order.id, nextStatus)}
            className="w-full rounded-lg bg-brand-red py-2.5 text-sm font-semibold text-white transition hover:bg-brand-redDark"
          >
            {NEXT_STATUS_LABEL[order.status]}
          </button>
        )}
        <div className={`grid gap-2 ${isFinal ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <button
            onClick={() => onPrint(order)}
            className="w-full rounded-lg border border-brand-goldSoft/20 py-2 text-xs font-semibold text-brand-muted transition hover:border-brand-goldSoft/40 hover:text-brand-cream"
          >
            Imprimir
          </button>
          {!isFinal && (
            <button
              onClick={() => onChangeStatus(order.id, 'cancelled')}
              className="w-full rounded-lg border border-red-500/30 py-2 text-xs font-semibold text-red-400 transition hover:bg-red-500/10"
            >
              Cancelar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
