import type { OrderStatus, PaymentStatus } from '@/lib/types';

const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  awaiting_confirmation: 'bg-amber-500/15 text-amber-300',
  confirmed: 'bg-sky-500/15 text-sky-300',
  preparing: 'bg-orange-500/15 text-orange-300',
  ready: 'bg-emerald-500/15 text-emerald-300',
  out_for_delivery: 'bg-indigo-500/15 text-indigo-300',
  completed: 'bg-emerald-600/20 text-emerald-400',
  cancelled: 'bg-red-500/15 text-red-300',
};

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_confirmation: 'Aguardando confirmação',
  confirmed: 'Confirmado',
  preparing: 'Em preparo',
  ready: 'Pronto',
  out_for_delivery: 'Saiu para entrega',
  completed: 'Concluído',
  cancelled: 'Cancelado',
};

const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: 'Pagamento pendente',
  approved: 'Pagamento aprovado',
  rejected: 'Pagamento recusado',
  expired: 'Pagamento expirado',
  refunded: 'Pagamento estornado',
  cancelled: 'Pagamento cancelado',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${ORDER_STATUS_STYLES[status]}`}>
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const style =
    status === 'approved'
      ? 'bg-emerald-500/15 text-emerald-300'
      : status === 'rejected' || status === 'cancelled'
        ? 'bg-red-500/15 text-red-300'
        : 'bg-amber-500/15 text-amber-300';
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{PAYMENT_STATUS_LABELS[status]}</span>;
}

export { ORDER_STATUS_LABELS };
