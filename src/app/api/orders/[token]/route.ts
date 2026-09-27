import { NextResponse } from 'next/server';
import { getOrderByTrackingToken } from '@/lib/orders';

export const dynamic = 'force-dynamic';

// Usado pela página pública de acompanhamento do pedido (polling leve, a
// cada poucos segundos) para refletir mudanças de status feitas pelo
// administrador sem exigir login do cliente.
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const order = await getOrderByTrackingToken(params.token);
  if (!order) {
    return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  }
  return NextResponse.json({ order });
}
