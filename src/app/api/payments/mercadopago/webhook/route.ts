import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPayment, verifyMercadoPagoSignature } from '@/lib/mercadopago';
import type { OrderStatus, PaymentStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Webhook de notificações do Mercado Pago.
 *
 * Regras de segurança/negócio aplicadas aqui (todas exigidas pelo projeto):
 *  1. A assinatura "x-signature" é validada com MERCADOPAGO_WEBHOOK_SECRET
 *     antes de processar qualquer coisa — notificações sem assinatura válida
 *     são rejeitadas com 401 e nada é gravado no banco.
 *  2. O status do pagamento NUNCA é lido do corpo da notificação. Sempre
 *     buscamos o pagamento de novo diretamente na API do Mercado Pago
 *     (getPayment) — a notificação só nos diz "algo mudou, vá conferir".
 *  3. Idempotência: cada notificação tem um id de evento único
 *     (query param "id" / "data.id"); gravamos em payment_events com uma
 *     constraint UNIQUE (provider, provider_event_id) e ignoramos duplicatas
 *     silenciosamente, então reenvios do Mercado Pago não aplicam o mesmo
 *     efeito duas vezes.
 *  4. Nunca confiamos apenas no retorno do navegador do cliente à página de
 *     sucesso — a confirmação definitiva do pedido só acontece aqui.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const rawBody = await req.text();
  let payload: any = {};
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    payload = {};
  }

  // O Mercado Pago envia o id do recurso tanto na query string quanto no corpo,
  // dependendo do tipo de notificação (webhook clássico vs. IPN legado).
  const dataId: string | undefined =
    payload?.data?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? undefined;
  const topic: string = payload?.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '';

  if (!dataId) {
    // Notificação sem id útil (ex.: eventos de teste do painel) — responde 200
    // para o Mercado Pago não ficar reenviando, mas não processa nada.
    return NextResponse.json({ ignored: true }, { status: 200 });
  }

  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  const signatureValid = verifyMercadoPagoSignature({
    xSignature: req.headers.get('x-signature'),
    xRequestId: req.headers.get('x-request-id'),
    dataId: String(dataId),
    webhookSecret: webhookSecret ?? '',
  });

  if (!webhookSecret || !signatureValid) {
    return NextResponse.json({ error: 'Assinatura inválida.' }, { status: 401 });
  }

  if (topic && topic !== 'payment') {
    // Só processamos notificações de pagamento; outros tópicos (merchant_order etc.)
    // são reconhecidos mas ignorados nesta versão.
    return NextResponse.json({ ignored: true }, { status: 200 });
  }

  const supabase = createAdminClient();

  // Idempotência: se este evento específico já foi processado, não faz nada.
  const { data: existingEvent } = await supabase
    .from('payment_events')
    .select('id')
    .eq('provider', 'mercadopago')
    .eq('provider_event_id', String(dataId))
    .maybeSingle();

  if (existingEvent) {
    return NextResponse.json({ duplicate: true }, { status: 200 });
  }

  let paymentSnapshot;
  try {
    paymentSnapshot = await getPayment(String(dataId));
  } catch (err) {
    // Não conseguimos confirmar com o Mercado Pago agora; pedimos para ele
    // tentar de novo mais tarde em vez de assumir qualquer status.
    return NextResponse.json({ error: 'Falha ao consultar pagamento.' }, { status: 502 });
  }

  const orderId = paymentSnapshot.externalReference;
  if (!orderId) {
    await supabase.from('payment_events').insert({
      provider: 'mercadopago',
      provider_event_id: String(dataId),
      event_type: topic || 'payment',
      raw_payload: payload,
      order_id: null,
    });
    return NextResponse.json({ ignored: true, reason: 'sem external_reference' }, { status: 200 });
  }

  const mappedStatus = mapMercadoPagoStatus(paymentSnapshot.status);

  const { data: order } = await supabase
    .from('orders')
    .select('id, status, payment_status, total_cents')
    .eq('id', orderId)
    .maybeSingle();

  if (!order) {
    await supabase.from('payment_events').insert({
      provider: 'mercadopago',
      provider_event_id: String(dataId),
      event_type: topic || 'payment',
      raw_payload: payload,
      order_id: null,
    });
    return NextResponse.json({ ignored: true, reason: 'pedido não encontrado' }, { status: 200 });
  }

  // Proteção extra: se o valor confirmado no Mercado Pago não bate com o
  // total gravado do pedido, não aprovamos automaticamente — fica pendente
  // para conferência manual do administrador.
  const amountMatches = paymentSnapshot.transactionAmountCents === order.total_cents;

  const updates: { payment_status: PaymentStatus; status?: OrderStatus } = {
    payment_status: amountMatches ? mappedStatus : 'pending',
  };
  if (amountMatches && mappedStatus === 'approved' && order.status === 'awaiting_confirmation') {
    updates.status = 'confirmed';
  }
  if (mappedStatus === 'rejected' || mappedStatus === 'cancelled') {
    // Pagamento recusado não cancela o pedido automaticamente — o cliente
    // pode tentar pagar de novo (Pix expira e pode ser reemitido, cartão pode
    // ser reenviado). Quem decide cancelar de fato é o administrador.
  }

  await supabase.from('orders').update(updates).eq('id', order.id);

  await supabase.from('payment_events').insert({
    provider: 'mercadopago',
    provider_event_id: String(dataId),
    event_type: topic || 'payment',
    raw_payload: payload,
    order_id: order.id,
  });

  return NextResponse.json({ ok: true });
}

function mapMercadoPagoStatus(status: string): PaymentStatus {
  switch (status) {
    case 'approved':
      return 'approved';
    case 'rejected':
      return 'rejected';
    case 'cancelled':
      return 'cancelled';
    case 'refunded':
    case 'charged_back':
      return 'refunded';
    case 'expired':
      return 'expired';
    case 'in_process':
    case 'in_mediation':
    case 'pending':
    default:
      return 'pending';
  }
}
