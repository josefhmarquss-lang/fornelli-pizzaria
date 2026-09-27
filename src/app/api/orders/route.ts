import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { computeCouponDiscount, computeLineTotal } from '@/lib/pricing';
import { createCardPreference, createPixPayment } from '@/lib/mercadopago';
import type { HalfAndHalfRule, PaymentMethod } from '@/lib/types';

export const dynamic = 'force-dynamic';

const itemSchema = z.object({
  cartItemId: z.string(),
  productId: z.string().uuid(),
  sizeId: z.string().uuid().nullable(),
  flavorIds: z.array(z.string().uuid()).max(6),
  crustId: z.string().uuid().nullable(),
  extraIds: z.array(z.string().uuid()).max(20),
  removedIngredients: z.array(z.string()).max(20),
  notes: z.string().max(300).optional().default(''),
  quantity: z.number().int().min(1).max(50),
});

const orderSchema = z.object({
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(8).max(20),
  fulfillmentType: z.enum(['delivery', 'pickup']),
  address: z
    .object({
      zip: z.string().max(12).optional().default(''),
      street: z.string().trim().min(1).max(200),
      number: z.string().trim().min(1).max(20),
      neighborhood: z.string().trim().min(1).max(120),
      complement: z.string().max(200).optional().default(''),
      reference: z.string().max(200).optional().default(''),
    })
    .nullable(),
  notes: z.string().max(300).optional().default(''),
  couponCode: z.string().max(40).nullable(),
  paymentMethod: z.enum(['pix', 'credit_card', 'cash_on_delivery', 'card_on_delivery']),
  items: z.array(itemSchema).min(1).max(50),
});

/**
 * Cria um pedido REAL. Este é o único caminho de escrita em public.orders /
 * public.order_items, e é o ponto crítico de segurança do sistema:
 *
 *  - Nenhum preço, nome ou disponibilidade vindo do corpo da requisição é
 *    confiado. Tudo é recarregado do banco de dados e recalculado aqui.
 *  - Produtos indisponíveis, tamanhos/sabores/bordas/adicionais desativados
 *    ou que não pertencem ao produto informado derrubam a requisição.
 *  - O cupom é revalidado do zero (mesmo que o cliente já tenha "aplicado"
 *    um cupom na tela do carrinho antes).
 *  - Usa a service role key porque não existe (propositalmente) policy de
 *    INSERT pública em public.orders.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = orderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Dados do pedido inválidos.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const input = parsed.data;

  if (input.fulfillmentType === 'delivery' && !input.address) {
    return NextResponse.json({ error: 'Endereço de entrega é obrigatório.' }, { status: 400 });
  }

  const supabase = createAdminClient();

  const { data: settings, error: settingsError } = await supabase
    .from('store_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle();
  if (settingsError || !settings) {
    return NextResponse.json({ error: 'Configuração da loja indisponível.' }, { status: 500 });
  }

  if (settings.store_status !== 'open' && !settings.allow_scheduled_orders) {
    return NextResponse.json(
      { error: 'A pizzaria está fechada no momento e não está aceitando pedidos agendados.' },
      { status: 409 }
    );
  }

  const paymentMethods = settings.payment_methods as Record<PaymentMethod, boolean>;
  if (!paymentMethods?.[input.paymentMethod]) {
    return NextResponse.json(
      { error: 'A forma de pagamento escolhida não está disponível.' },
      { status: 400 }
    );
  }

  // --------------------------------------------------------------------
  // Recarrega e valida cada item do zero.
  // --------------------------------------------------------------------
  const productIds = [...new Set(input.items.map((i) => i.productId))];
  const { data: products, error: productsError } = await supabase
    .from('products')
    .select('*')
    .in('id', productIds);
  if (productsError) {
    return NextResponse.json({ error: 'Erro ao validar produtos.' }, { status: 500 });
  }
  const productsById = new Map((products ?? []).map((p) => [p.id, p]));

  const { data: sizes } = await supabase.from('product_sizes').select('*').in('product_id', productIds);
  const sizesById = new Map((sizes ?? []).map((s) => [s.id, s]));

  const flavorIds = [...new Set(input.items.flatMap((i) => i.flavorIds))];
  const { data: flavors } =
    flavorIds.length > 0
      ? await supabase.from('flavors').select('*').in('id', flavorIds)
      : { data: [] as never[] };
  const flavorsById = new Map((flavors ?? []).map((f) => [f.id, f]));

  const { data: allowedFlavorLinks } = await supabase
    .from('product_flavors')
    .select('product_id, flavor_id')
    .in('product_id', productIds);
  const allowedFlavorsByProduct = new Map<string, Set<string>>();
  for (const link of allowedFlavorLinks ?? []) {
    const set = allowedFlavorsByProduct.get(link.product_id) ?? new Set<string>();
    set.add(link.flavor_id);
    allowedFlavorsByProduct.set(link.product_id, set);
  }

  const crustIds = [...new Set(input.items.map((i) => i.crustId).filter((id): id is string => Boolean(id)))];
  const { data: crusts } =
    crustIds.length > 0 ? await supabase.from('crusts').select('*').in('id', crustIds) : { data: [] as never[] };
  const crustsById = new Map((crusts ?? []).map((c) => [c.id, c]));

  const extraIds = [...new Set(input.items.flatMap((i) => i.extraIds))];
  const { data: extras } =
    extraIds.length > 0 ? await supabase.from('extras').select('*').in('id', extraIds) : { data: [] as never[] };
  const extrasById = new Map((extras ?? []).map((e) => [e.id, e]));

  const { data: removableRows } = await supabase
    .from('product_removable_ingredients')
    .select('product_id, name')
    .in('product_id', productIds);
  const removableByProduct = new Map<string, Set<string>>();
  for (const r of removableRows ?? []) {
    const set = removableByProduct.get(r.product_id) ?? new Set<string>();
    set.add(r.name);
    removableByProduct.set(r.product_id, set);
  }

  const halfAndHalfRule = settings.half_and_half_price_rule as HalfAndHalfRule;

  const orderItemsToInsert: Record<string, unknown>[] = [];
  let subtotalCents = 0;

  for (const item of input.items) {
    const product = productsById.get(item.productId);
    if (!product || product.is_archived) {
      return NextResponse.json(
        { error: `Um dos itens do carrinho não existe mais no cardápio.` },
        { status: 409 }
      );
    }
    if (!product.is_available) {
      return NextResponse.json(
        { error: `"${product.name}" está indisponível no momento. Remova-o do carrinho.` },
        { status: 409 }
      );
    }

    let sizePriceCents = product.promo_price_cents ?? product.base_price_cents;
    let sizeName: string | null = null;
    let maxFlavors = product.max_flavors_default;

    if (item.sizeId) {
      const size = sizesById.get(item.sizeId);
      if (!size || size.product_id !== product.id) {
        return NextResponse.json({ error: `Tamanho inválido para "${product.name}".` }, { status: 409 });
      }
      if (!size.is_available) {
        return NextResponse.json(
          { error: `O tamanho "${size.name}" de "${product.name}" está indisponível.` },
          { status: 409 }
        );
      }
      sizePriceCents = size.promo_price_cents ?? size.price_cents;
      sizeName = size.name;
      maxFlavors = size.max_flavors;
    }

    if (sizePriceCents == null) {
      return NextResponse.json({ error: `Preço não configurado para "${product.name}".` }, { status: 409 });
    }

    if (item.flavorIds.length > maxFlavors) {
      return NextResponse.json(
        { error: `"${product.name}" permite no máximo ${maxFlavors} sabor(es) para o tamanho escolhido.` },
        { status: 409 }
      );
    }
    const allowedFlavors = allowedFlavorsByProduct.get(product.id) ?? new Set<string>();
    const resolvedFlavors: { additional_price_cents: number; name: string }[] = [];
    for (const flavorId of item.flavorIds) {
      const flavor = flavorsById.get(flavorId);
      if (!flavor || !allowedFlavors.has(flavorId)) {
        return NextResponse.json(
          { error: `Sabor inválido selecionado para "${product.name}".` },
          { status: 409 }
        );
      }
      if (!flavor.is_available) {
        return NextResponse.json({ error: `O sabor "${flavor.name}" está indisponível.` }, { status: 409 });
      }
      resolvedFlavors.push({ additional_price_cents: flavor.additional_price_cents, name: flavor.name });
    }

    let crustPriceCents = 0;
    let crustSnapshot: { name: string; price_cents: number } | null = null;
    if (item.crustId) {
      const crust = crustsById.get(item.crustId);
      if (!crust) {
        return NextResponse.json({ error: 'Borda inválida.' }, { status: 409 });
      }
      if (!crust.is_available) {
        return NextResponse.json({ error: `A borda "${crust.name}" está indisponível.` }, { status: 409 });
      }
      crustPriceCents = crust.price_cents;
      crustSnapshot = { name: crust.name, price_cents: crust.price_cents };
    }

    const resolvedExtras: { extraId: string; name: string; price_cents: number }[] = [];
    for (const extraId of item.extraIds) {
      const extra = extrasById.get(extraId);
      if (!extra) {
        return NextResponse.json({ error: 'Adicional inválido.' }, { status: 409 });
      }
      if (!extra.is_available) {
        return NextResponse.json({ error: `O adicional "${extra.name}" está indisponível.` }, { status: 409 });
      }
      resolvedExtras.push({ extraId, name: extra.name, price_cents: extra.price_cents });
    }

    const allowedRemovable = removableByProduct.get(product.id) ?? new Set<string>();
    const validRemoved = item.removedIngredients.filter((name) => allowedRemovable.has(name));

    const breakdown = computeLineTotal({
      sizePriceCents,
      flavors: resolvedFlavors,
      halfAndHalfRule,
      crustPriceCents,
      extraPricesCents: resolvedExtras.map((e) => e.price_cents),
      quantity: item.quantity,
    });

    subtotalCents += breakdown.totalPriceCents;

    orderItemsToInsert.push({
      product_id: product.id,
      product_name_snapshot: product.name,
      size_name_snapshot: sizeName,
      quantity: item.quantity,
      unit_price_cents: breakdown.unitPriceCents,
      total_price_cents: breakdown.totalPriceCents,
      flavors_snapshot: resolvedFlavors.map((f) => ({ name: f.name, additional_price_cents: f.additional_price_cents })),
      crust_snapshot: crustSnapshot,
      extras_snapshot: resolvedExtras.map((e) => ({ name: e.name, price_cents: e.price_cents })),
      removed_ingredients_snapshot: validRemoved,
      notes: item.notes || null,
    });
  }

  if (settings.min_order_cents > 0 && subtotalCents < settings.min_order_cents) {
    return NextResponse.json(
      { error: `Pedido mínimo de ${(settings.min_order_cents / 100).toFixed(2)} não atingido.` },
      { status: 409 }
    );
  }

  // --------------------------------------------------------------------
  // Taxa de entrega
  // --------------------------------------------------------------------
  let deliveryFeeCents = 0;
  if (input.fulfillmentType === 'delivery' && input.address) {
    const { data: zone } = await supabase
      .from('delivery_zones')
      .select('*')
      .ilike('neighborhood', input.address.neighborhood.trim())
      .eq('is_active', true)
      .maybeSingle();
    deliveryFeeCents = zone?.fee_cents ?? 0;
  }
  const freeDelivery =
    settings.free_delivery_min_cents != null && subtotalCents >= settings.free_delivery_min_cents;
  if (freeDelivery) deliveryFeeCents = 0;

  // --------------------------------------------------------------------
  // Cupom (revalidado do zero — nunca confia no desconto calculado no cliente)
  // --------------------------------------------------------------------
  let discountCents = 0;
  let couponId: string | null = null;
  let couponCodeUsed: string | null = null;

  if (input.couponCode) {
    const { data: coupon } = await supabase
      .from('coupons')
      .select('*')
      .eq('code', input.couponCode.trim().toUpperCase())
      .maybeSingle();

    const validation = validateCoupon(coupon, subtotalCents);
    if (validation.valid && coupon) {
      discountCents = computeCouponDiscount({
        subtotalCents,
        discountType: coupon.discount_type,
        discountValue: coupon.discount_value,
      });
      couponId = coupon.id;
      couponCodeUsed = coupon.code;
    }
    // Se o cupom não for mais válido no momento da finalização (expirou,
    // atingiu o limite de usos etc.), o pedido segue sem desconto em vez de
    // falhar — o valor final sempre é o recalculado aqui pelo servidor.
  }

  const totalCents = Math.max(0, subtotalCents + deliveryFeeCents - discountCents);

  // --------------------------------------------------------------------
  // Cria o pedido
  // --------------------------------------------------------------------
  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert({
      customer_name: input.customerName,
      customer_phone: input.customerPhone,
      fulfillment_type: input.fulfillmentType,
      address_zip: input.address?.zip || null,
      address_street: input.address?.street || null,
      address_number: input.address?.number || null,
      address_neighborhood: input.address?.neighborhood || null,
      address_complement: input.address?.complement || null,
      address_reference: input.address?.reference || null,
      subtotal_cents: subtotalCents,
      delivery_fee_cents: deliveryFeeCents,
      discount_cents: discountCents,
      total_cents: totalCents,
      coupon_id: couponId,
      coupon_code: couponCodeUsed,
      notes: input.notes || null,
      payment_method: input.paymentMethod,
      payment_status: 'pending',
      status: 'awaiting_confirmation',
    })
    .select('id, display_number, tracking_token, total_cents')
    .single();

  if (orderError || !order) {
    return NextResponse.json({ error: 'Não foi possível criar o pedido.' }, { status: 500 });
  }

  const { error: itemsError } = await supabase
    .from('order_items')
    .insert(orderItemsToInsert.map((row) => ({ ...row, order_id: order.id })));

  if (itemsError) {
    await supabase.from('orders').delete().eq('id', order.id);
    return NextResponse.json({ error: 'Não foi possível salvar os itens do pedido.' }, { status: 500 });
  }

  if (couponId) {
    await supabase.rpc('increment_coupon_uses', { coupon_id_input: couponId });
  }

  // --------------------------------------------------------------------
  // Pagamento
  // --------------------------------------------------------------------
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
  const notificationUrl = `${siteUrl}/api/payments/mercadopago/webhook`;

  if (input.paymentMethod === 'pix') {
    try {
      const pix = await createPixPayment({
        orderId: order.id,
        amountCents: totalCents,
        payerEmail: 'cliente@fornellipizzaria.com.br',
        payerFirstName: input.customerName.split(' ')[0] ?? 'Cliente',
        description: `Pedido #${order.display_number} — ${settings.name}`,
        notificationUrl,
      });

      await supabase
        .from('orders')
        .update({ payment_provider: 'mercadopago', payment_provider_reference: pix.providerPaymentId })
        .eq('id', order.id);

      return NextResponse.json({
        order: { id: order.id, displayNumber: order.display_number, trackingToken: order.tracking_token, totalCents },
        payment: {
          method: 'pix',
          pix: { qrCode: pix.qrCode, qrCodeBase64: pix.qrCodeBase64, ticketUrl: pix.ticketUrl },
        },
      });
    } catch (err) {
      await supabase
        .from('orders')
        .update({ status: 'cancelled', payment_status: 'cancelled' })
        .eq('id', order.id);
      return NextResponse.json(
        {
          error:
            'Não foi possível gerar a cobrança Pix agora (credenciais do Mercado Pago podem não estar ' +
            'configuradas ainda). Escolha outra forma de pagamento ou tente novamente em instantes.',
          detail: err instanceof Error ? err.message : undefined,
        },
        { status: 502 }
      );
    }
  }

  if (input.paymentMethod === 'credit_card') {
    try {
      const pref = await createCardPreference({
        orderId: order.id,
        amountCents: totalCents,
        description: `Pedido #${order.display_number} — ${settings.name}`,
        notificationUrl,
        successUrl: `${siteUrl}/pedido/${order.tracking_token}`,
        failureUrl: `${siteUrl}/pedido/${order.tracking_token}`,
        pendingUrl: `${siteUrl}/pedido/${order.tracking_token}`,
      });

      await supabase
        .from('orders')
        .update({ payment_provider: 'mercadopago', payment_provider_reference: pref.preferenceId })
        .eq('id', order.id);

      return NextResponse.json({
        order: { id: order.id, displayNumber: order.display_number, trackingToken: order.tracking_token, totalCents },
        payment: { method: 'credit_card', redirectUrl: pref.initPoint },
      });
    } catch (err) {
      await supabase
        .from('orders')
        .update({ status: 'cancelled', payment_status: 'cancelled' })
        .eq('id', order.id);
      return NextResponse.json(
        {
          error:
            'Não foi possível iniciar o pagamento com cartão agora (credenciais do Mercado Pago podem não ' +
            'estar configuradas ainda). Escolha outra forma de pagamento ou tente novamente em instantes.',
          detail: err instanceof Error ? err.message : undefined,
        },
        { status: 502 }
      );
    }
  }

  // Dinheiro ou cartão na entrega/retirada: nenhuma integração externa.
  return NextResponse.json({
    order: { id: order.id, displayNumber: order.display_number, trackingToken: order.tracking_token, totalCents },
    payment: { method: input.paymentMethod },
  });
}

function validateCoupon(
  coupon:
    | {
        is_active: boolean;
        min_order_cents: number;
        max_uses: number | null;
        uses_count: number;
        starts_at: string | null;
        expires_at: string | null;
      }
    | null
    | undefined,
  subtotalCents: number
): { valid: boolean; reason?: string } {
  if (!coupon) return { valid: false, reason: 'Cupom não encontrado.' };
  if (!coupon.is_active) return { valid: false, reason: 'Cupom inativo.' };
  if (coupon.min_order_cents > subtotalCents) return { valid: false, reason: 'Pedido abaixo do mínimo exigido pelo cupom.' };
  if (coupon.max_uses != null && coupon.uses_count >= coupon.max_uses) {
    return { valid: false, reason: 'Cupom esgotado.' };
  }
  const now = new Date();
  if (coupon.starts_at && new Date(coupon.starts_at) > now) return { valid: false, reason: 'Cupom ainda não é válido.' };
  if (coupon.expires_at && new Date(coupon.expires_at) < now) return { valid: false, reason: 'Cupom expirado.' };
  return { valid: true };
}
