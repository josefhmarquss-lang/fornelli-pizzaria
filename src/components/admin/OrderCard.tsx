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

  return (
    <div className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-4 shadow-card">
      <div className="mb-2 flex items-start justify-between">
        <div>
          <p className="font-display font-bold text-brand-cream">
            #{order.display_number} · {order.customer_name}
          </p>
          <p className="text-xs text-brand-muted">
            {new Date(order.created_at).toLocaleString('pt-BR')} ·{' '}
            {order.fulfillment_type === 'delivery' ? 'Entrega' : 'Retirada'}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <OrderStatusBadge status={order.status} />
          <PaymentStatusBadge status={order.payment_status} />
        </div>
      </div>

      <ul className="mb-2 space-y-1 border-y border-brand-goldSoft/10 py-2 text-sm text-brand-muted">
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
        <p className="mb-2 text-xs text-brand-muted">
          {order.address_street}, {order.address_number} — {order.address_neighborhood}
          {order.address_complement ? ` (${order.address_complement})` : ''}
        </p>
      )}

      <p className="mb-3 text-xs text-brand-muted">Telefone: {order.customer_phone}</p>

      <div className="mb-3 flex items-center justify-between">
        <span className="font-bold text-brand-gold">{formatCentsToBRL(order.total_cents)}</span>
      </div>

      <div className="flex flex-col gap-2">
        {nextStatus && (
          <button
            onClick={() => onChangeStatus(order.id, nextStatus)}
            className="w-full rounded-full bg-brand-red px-3 py-2 text-sm font-semibold text-white"
          >
            {NEXT_STATUS_LABEL[order.status]}
          </button>
        )}
        <div className="flex gap-2">
          <button
            onClick={() => onPrint(order)}
            className="flex-1 rounded-full border border-brand-goldSoft/20 px-3 py-1.5 text-xs font-semibold text-brand-muted hover:text-brand-cream"
          >
            Imprimir
          </button>
          {order.status !== 'cancelled' && order.status !== 'completed' && (
            <button
              onClick={() => onChangeStatus(order.id, 'cancelled')}
              className="flex-1 rounded-full border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-400"
            >
              Cancelar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
