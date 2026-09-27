import Link from 'next/link';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatCentsToBRL } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

type Period = 'today' | 'week' | 'month';

function getRangeStart(period: Period): Date {
  const now = new Date();
  if (period === 'today') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (period === 'week') {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    return d;
  }
  const d = new Date(now);
  d.setMonth(d.getMonth() - 1);
  return d;
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: { period?: string };
}) {
  const period = (['today', 'week', 'month'].includes(searchParams.period ?? '')
    ? searchParams.period
    : 'today') as Period;

  const supabase = createServerSupabaseClient();
  const since = getRangeStart(period).toISOString();

  // A leitura aqui usa o client autenticado do admin (respeitando RLS via
  // public.is_admin()), não a service role — o dashboard só existe para
  // quem já está autorizado pelo banco a ler public.orders.
  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, status, payment_status, payment_method, total_cents, created_at')
    .gte('created_at', since);

  if (error) {
    return <p className="text-red-400">Erro ao carregar dashboard: {error.message}</p>;
  }

  const rows = orders ?? [];

  const orderIds = rows.map((o) => o.id);
  const { data: topItems } =
    orderIds.length > 0
      ? await supabase.from('order_items').select('product_name_snapshot, quantity').in('order_id', orderIds)
      : { data: [] as { product_name_snapshot: string; quantity: number }[] };
  const paidOrders = rows.filter((o) => o.payment_status === 'approved' || o.payment_method !== 'pix');
  const revenueCents = rows
    .filter((o) => o.status !== 'cancelled' && (o.payment_status === 'approved' || o.payment_method === 'cash_on_delivery' || o.payment_method === 'card_on_delivery'))
    .reduce((acc, o) => acc + o.total_cents, 0);

  const countByStatus = {
    awaiting_confirmation: rows.filter((o) => o.status === 'awaiting_confirmation').length,
    confirmed: rows.filter((o) => o.status === 'confirmed').length,
    preparing: rows.filter((o) => o.status === 'preparing').length,
    ready: rows.filter((o) => o.status === 'ready').length,
    out_for_delivery: rows.filter((o) => o.status === 'out_for_delivery').length,
    completed: rows.filter((o) => o.status === 'completed').length,
    cancelled: rows.filter((o) => o.status === 'cancelled').length,
  };

  const validOrdersForTicket = rows.filter((o) => o.status !== 'cancelled');
  const avgTicketCents =
    validOrdersForTicket.length > 0
      ? Math.round(validOrdersForTicket.reduce((acc, o) => acc + o.total_cents, 0) / validOrdersForTicket.length)
      : 0;

  const productTotals = new Map<string, number>();
  for (const item of topItems ?? []) {
    productTotals.set(
      item.product_name_snapshot,
      (productTotals.get(item.product_name_snapshot) ?? 0) + item.quantity
    );
  }
  const topProducts = [...productTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Dashboard</h1>
        <div className="flex gap-2 text-sm">
          {(['today', 'week', 'month'] as Period[]).map((p) => (
            <Link
              key={p}
              href={`/admin?period=${p}`}
              className={`rounded-full px-3 py-1.5 ${period === p ? 'bg-brand-gold text-brand-bg' : 'bg-brand-surface2 text-brand-muted'}`}
            >
              {p === 'today' ? 'Hoje' : p === 'week' ? '7 dias' : '30 dias'}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        <Kpi label="Faturamento" value={formatCentsToBRL(revenueCents)} highlight />
        <Kpi label="Pedidos recebidos" value={String(rows.length)} />
        <Kpi label="Ticket médio" value={formatCentsToBRL(avgTicketCents)} />
        <Kpi label="Aguardando confirmação" value={String(countByStatus.awaiting_confirmation)} />
        <Kpi label="Em preparo" value={String(countByStatus.preparing)} />
        <Kpi label="Prontos" value={String(countByStatus.ready)} />
        <Kpi label="Em entrega" value={String(countByStatus.out_for_delivery)} />
        <Kpi label="Concluídos" value={String(countByStatus.completed)} />
        <Kpi label="Cancelados" value={String(countByStatus.cancelled)} />
      </div>

      <div className="mt-8 rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-5">
        <h2 className="mb-3 font-display font-semibold text-brand-cream">Produtos mais vendidos no período</h2>
        {topProducts.length === 0 ? (
          <p className="text-sm text-brand-muted">Sem vendas registradas neste período.</p>
        ) : (
          <ol className="space-y-1 text-sm text-brand-muted">
            {topProducts.map(([name, qty], idx) => (
              <li key={name} className="flex justify-between">
                <span>
                  {idx + 1}. {name}
                </span>
                <span className="font-semibold text-brand-cream">{qty} un.</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <p className="mt-6 text-xs text-brand-muted/60">
        Faturamento considera apenas pedidos não cancelados com pagamento aprovado (Pix/cartão online) ou
        combinado na entrega/retirada. Pedidos com Pix/cartão ainda pendentes não entram no faturamento até a
        confirmação do provedor de pagamento.
      </p>
    </div>
  );
}

function Kpi({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-4 shadow-card">
      <p className="text-xs text-brand-muted">{label}</p>
      <p className={`mt-1 text-xl font-bold ${highlight ? 'text-brand-gold' : 'text-brand-cream'}`}>{value}</p>
    </div>
  );
}
