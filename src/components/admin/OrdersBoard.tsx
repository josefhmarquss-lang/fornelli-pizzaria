'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Order, OrderItem, OrderStatus } from '@/lib/types';
import OrderCard from './OrderCard';
import { ORDER_STATUS_LABELS } from './StatusBadge';

export interface AdminOrder extends Order {
  items: OrderItem[];
}

const COLUMNS: OrderStatus[] = [
  'awaiting_confirmation',
  'confirmed',
  'preparing',
  'ready',
  'out_for_delivery',
];

/**
 * Painel de pedidos em tempo real.
 *
 * Usa Supabase Realtime (Postgres Changes) na tabela public.orders. Como o
 * cliente do navegador está autenticado como admin, a policy
 * "orders_admin_read" permite que ele receba os eventos — um cliente comum
 * (não logado) não consegue se inscrever nesta tabela, então nenhum dado de
 * pedido vaza para o site público por aqui.
 *
 * Além do realtime, o alerta sonoro/visual não depende de notificações do
 * navegador (que podem estar bloqueadas) — toca um beep local e pisca o
 * título da aba, conforme exigido pelo projeto.
 */
export default function OrdersBoard({
  initialOrders,
  activeStatuses,
}: {
  initialOrders: AdminOrder[];
  activeStatuses: OrderStatus[];
}) {
  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const audioCtxRef = useRef<AudioContext | null>(null);

  function playAlertBeep() {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      audioCtxRef.current = audioCtxRef.current ?? new AudioCtx();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } catch {
      // Ambientes sem suporte a Web Audio simplesmente não tocam o som.
    }
  }

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel('admin-orders-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders' },
        async (payload) => {
          const newOrder = payload.new as Order;
          const { data: items } = await supabase
            .from('order_items')
            .select('*')
            .eq('order_id', newOrder.id);
          setOrders((prev) => [{ ...newOrder, items: items ?? [] }, ...prev]);
          playAlertBeep();
          document.title = '🔔 Novo pedido! — Fornelli Admin';
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        (payload) => {
          const updated = payload.new as Order;
          setOrders((prev) => prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)));
        }
      )
      .subscribe();

    function resetTitle() {
      document.title = 'Fornelli Pizzaria — Painel administrativo';
    }
    window.addEventListener('focus', resetTitle);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', resetTitle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundEnabled]);

  async function handleChangeStatus(orderId: string, status: OrderStatus) {
    const supabase = createClient();
    const previous = orders.find((o) => o.id === orderId)?.status;
    // Atualização otimista — o listener de UPDATE acima confirma o valor real
    // vindo do banco logo em seguida.
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
    const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
    if (error) {
      // Reverte a atualização otimista e avisa — sem isso, uma falha (ex.: de
      // permissão no banco) fica invisível e o botão "parece" não fazer nada.
      setOrders((prev) => prev.map((o) => (o.id === orderId && previous ? { ...o, status: previous } : o)));
      window.alert(`Não foi possível atualizar o status do pedido: ${error.message}`);
    }
  }

  function handlePrint(order: AdminOrder) {
    const printWindow = window.open('', '_blank', 'width=380,height=600');
    if (!printWindow) return;
    const itemsHtml = order.items
      .map(
        (item) => `
        <div style="margin-bottom:6px;">
          <strong>${item.quantity}x ${item.product_name_snapshot}${item.size_name_snapshot ? ` (${item.size_name_snapshot})` : ''}</strong>
          ${item.flavors_snapshot.length ? `<div>Sabores: ${item.flavors_snapshot.map((f) => f.name).join(' / ')}</div>` : ''}
          ${item.crust_snapshot ? `<div>Borda: ${item.crust_snapshot.name}</div>` : ''}
          ${item.extras_snapshot.length ? `<div>Adicionais: ${item.extras_snapshot.map((e) => e.name).join(', ')}</div>` : ''}
          ${item.removed_ingredients_snapshot.length ? `<div>SEM: ${item.removed_ingredients_snapshot.join(', ')}</div>` : ''}
          ${item.notes ? `<div>Obs.: ${item.notes}</div>` : ''}
        </div>`
      )
      .join('');

    printWindow.document.write(`
      <html><head><title>Pedido #${order.display_number}</title>
      <style>
        body { font-family: monospace; font-size: 13px; padding: 12px; color: #000; }
        hr { border-top: 1px dashed #000; }
      </style>
      </head><body>
        <h2>Pedido #${order.display_number}</h2>
        <p>${new Date(order.created_at).toLocaleString('pt-BR')}</p>
        <p><strong>${order.customer_name}</strong> — ${order.customer_phone}</p>
        <p>${order.fulfillment_type === 'delivery' ? `Entrega: ${order.address_street}, ${order.address_number} - ${order.address_neighborhood}` : 'RETIRADA NO LOCAL'}</p>
        <hr />
        ${itemsHtml}
        <hr />
        ${order.notes ? `<p>Obs. gerais: ${order.notes}</p>` : ''}
        <p><strong>TOTAL: ${(order.total_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></p>
        <script>window.print();</script>
      </body></html>
    `);
    printWindow.document.close();
  }

  const visibleOrders = orders.filter((o) => activeStatuses.includes(o.status));

  return (
    <div>
      <div className="mb-4 flex items-center gap-2 text-sm text-brand-muted">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={soundEnabled} onChange={(e) => setSoundEnabled(e.target.checked)} />
          Alerta sonoro para novos pedidos
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {COLUMNS.map((status) => (
          <div key={status}>
            <h3 className="mb-2 text-sm font-semibold text-brand-muted">{ORDER_STATUS_LABELS[status]}</h3>
            <div className="space-y-3">
              {visibleOrders
                .filter((o) => o.status === status)
                .map((order) => (
                  <OrderCard key={order.id} order={order} onChangeStatus={handleChangeStatus} onPrint={handlePrint} />
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
