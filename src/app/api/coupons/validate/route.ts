import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { computeCouponDiscount } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

const schema = z.object({
  code: z.string().trim().min(1).max(40),
  subtotalCents: z.number().int().min(0),
});

/**
 * Validação de cupom para EXIBIÇÃO no carrinho (prévia). A validação real e
 * definitiva acontece de novo, do zero, dentro de POST /api/orders — esta
 * rota nunca é a fonte de verdade financeira, só evita frustrar o cliente
 * tarde demais no fluxo.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: coupon } = await supabase
    .from('coupons')
    .select('*')
    .eq('code', parsed.data.code.toUpperCase())
    .maybeSingle();

  if (!coupon || !coupon.is_active) {
    return NextResponse.json({ error: 'Cupom inválido ou inativo.' }, { status: 404 });
  }
  if (coupon.min_order_cents > parsed.data.subtotalCents) {
    return NextResponse.json(
      { error: `Pedido mínimo para este cupom: R$ ${(coupon.min_order_cents / 100).toFixed(2)}.` },
      { status: 409 }
    );
  }
  if (coupon.max_uses != null && coupon.uses_count >= coupon.max_uses) {
    return NextResponse.json({ error: 'Este cupom já atingiu o limite de usos.' }, { status: 409 });
  }
  const now = new Date();
  if (coupon.starts_at && new Date(coupon.starts_at) > now) {
    return NextResponse.json({ error: 'Este cupom ainda não é válido.' }, { status: 409 });
  }
  if (coupon.expires_at && new Date(coupon.expires_at) < now) {
    return NextResponse.json({ error: 'Este cupom expirou.' }, { status: 409 });
  }

  const discountCents = computeCouponDiscount({
    subtotalCents: parsed.data.subtotalCents,
    discountType: coupon.discount_type,
    discountValue: coupon.discount_value,
  });

  return NextResponse.json({ discountCents });
}
