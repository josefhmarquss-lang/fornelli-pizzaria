import type { HalfAndHalfRule } from '@/lib/types';

/**
 * Regras de cálculo de preço — usadas tanto no cliente (para exibir uma
 * prévia instantânea ao personalizar a pizza) quanto no servidor (única
 * fonte de verdade, chamada por POST /api/orders). O cliente NUNCA deve
 * ser confiado: o servidor sempre recalcula tudo do zero a partir do
 * banco de dados antes de gravar um pedido (ver src/app/api/orders/route.ts).
 */

export interface FlavorPriceInput {
  additional_price_cents: number;
}

/**
 * Calcula o acréscimo de preço referente aos sabores escolhidos (pizza
 * inteira ou meio a meio), conforme a regra comercial configurada pelo
 * administrador em store_settings.half_and_half_price_rule.
 */
export function computeFlavorsSurcharge(
  flavors: FlavorPriceInput[],
  rule: HalfAndHalfRule
): number {
  if (flavors.length === 0) return 0;
  const values = flavors.map((f) => f.additional_price_cents);

  switch (rule) {
    case 'sum':
      return values.reduce((acc, v) => acc + v, 0);
    case 'average':
      return Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
    case 'highest':
    default:
      return Math.max(...values);
  }
}

export interface PricedLineBreakdown {
  sizePriceCents: number;
  flavorsSurchargeCents: number;
  crustPriceCents: number;
  extrasTotalCents: number;
  unitPriceCents: number;
  totalPriceCents: number;
}

export function computeLineTotal(params: {
  sizePriceCents: number;
  flavors: FlavorPriceInput[];
  halfAndHalfRule: HalfAndHalfRule;
  crustPriceCents: number;
  extraPricesCents: number[];
  quantity: number;
}): PricedLineBreakdown {
  const flavorsSurchargeCents = computeFlavorsSurcharge(params.flavors, params.halfAndHalfRule);
  const extrasTotalCents = params.extraPricesCents.reduce((acc, v) => acc + v, 0);
  const unitPriceCents =
    params.sizePriceCents + flavorsSurchargeCents + params.crustPriceCents + extrasTotalCents;
  const totalPriceCents = unitPriceCents * params.quantity;

  return {
    sizePriceCents: params.sizePriceCents,
    flavorsSurchargeCents,
    crustPriceCents: params.crustPriceCents,
    extrasTotalCents,
    unitPriceCents,
    totalPriceCents,
  };
}

export function computeCouponDiscount(params: {
  subtotalCents: number;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
}): number {
  if (params.discountType === 'percentage') {
    return Math.round((params.subtotalCents * params.discountValue) / 100);
  }
  return Math.min(params.discountValue, params.subtotalCents);
}

export function formatCentsToBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
