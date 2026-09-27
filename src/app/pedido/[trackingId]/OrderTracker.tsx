'use client';

import { useEffect, useState } from 'react';
import { formatCentsToBRL } from '@/lib/pricing';
import type { OrderTrackingView } from '@/lib/orders';
import type { OrderStatus } from '@/lib/types';

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'awaiting_confirmation', label: 'Aguardando confirmação' },
  { status: 'confirmed', label: 'Confirmado' },
  { status: 'preparing', label: 'Em preparo' },
  { status: 'ready', label: 'Pronto' },
  { status: 'out_for_delivery', label: 'Saiu para entrega' },
  { status: 'completed', label: 'Concluído' },
];

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Pagamento pendente',
  approved: 'Pagamento aprovado',
  rejected: 'Pagamento recusado',
  expired: 'Pagamento expirado',
  refunded: 'Pagamento estornado',
  cancelled: 'Pagamento cancelado',
};

export default function OrderTracker({
  trackingId,
  initialOrder,
}: {
  trackingId: string;
  initialOrder: OrderTrackingView;
}) {
  const [order, setOrder] = useState(initialOrder);

  useEffect(() => {
    if (order.status === 'completed' || order.status === 'cancelled') return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/orders/${trackingId}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          setOrder(data.order);
        }
      } catch {
        // Silencioso — próxima tentativa em breve. Não interrompe a experiência do cliente.
      }
    }, 8000);

    return () => clearInterval(interval);
  }, [trackingId, order.status]);

  const cancelled = order.status === 'cancelled';
  const currentStepIndex = STEPS.findIndex((s) => s.status === order.status);

  return (
    <div className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-6 text-brand-cream shadow-card">
      <h1 className="font-display text-2xl font-bold">Pedido #{order.displayNumber}</h1>
      <p className="mt-1 text-sm text-brand-muted">
        {new Date(order.createdAt).toLocaleString('pt-BR')}
      </p>

      {cancelled ? (
        <div className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          Este pedido foi cancelado.
        </div>
      ) : (
        <ol className="mt-6 space-y-3">
          {STEPS.map((step, idx) => {
            const done = idx <= currentStepIndex;
            return (
              <li key={step.status} className="flex items-center gap-3">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    done ? 'bg-brand-gold text-brand-bg' : 'bg-brand-surface2 text-brand-muted'
                  }`}
                >
                  {idx + 1}
                </span>
                <span className={done ? 'font-semibold text-brand-cream' : 'text-brand-muted'}>
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-6 border-t border-brand-goldSoft/10 pt-4 text-sm">
        <p className="text-brand-muted">{PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus}</p>
        <p className="mt-2 font-semibold text-brand-gold">Total: {formatCentsToBRL(order.totalCents)}</p>
      </div>

      <div className="mt-4 space-y-1 text-sm text-brand-muted">
        {order.items.map((item, idx) => (
          <p key={idx}>
            {item.quantity}x {item.product_name_snapshot}
            {item.size_name_snapshot ? ` (${item.size_name_snapshot})` : ''} —{' '}
            {formatCentsToBRL(item.total_price_cents)}
          </p>
        ))}
      </div>

      <p className="mt-6 text-xs text-brand-muted/70">
        Esta página atualiza automaticamente. Guarde o link para acompanhar seu pedido.
      </p>
    </div>
  );
}
