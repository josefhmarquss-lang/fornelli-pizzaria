import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatCentsToBRL } from '@/lib/pricing';
import { createCoupon, deleteCoupon, toggleCoupon } from './actions';

export const dynamic = 'force-dynamic';

export default async function AdminCouponsPage() {
  const supabase = createServerSupabaseClient();
  const { data: coupons } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });

  return (
    <div className="space-y-8">
      <h1 className="font-display text-2xl font-bold">Cupons e promoções</h1>

      <div className="space-y-3">
        {(coupons ?? []).map((coupon) => (
          <div
            key={coupon.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-4"
          >
            <div>
              <p className="font-mono font-bold text-brand-gold">{coupon.code}</p>
              <p className="text-xs text-brand-muted">
                {coupon.discount_type === 'percentage'
                  ? `${coupon.discount_value}% de desconto`
                  : `${formatCentsToBRL(coupon.discount_value)} de desconto`}{' '}
                · Pedido mínimo: {formatCentsToBRL(coupon.min_order_cents)} · Usos:{' '}
                {coupon.uses_count}
                {coupon.max_uses ? `/${coupon.max_uses}` : ''}
                {coupon.expires_at && ` · Expira em ${new Date(coupon.expires_at).toLocaleDateString('pt-BR')}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <form action={toggleCoupon}>
                <input type="hidden" name="id" value={coupon.id} />
                <input type="hidden" name="is_active" value={coupon.is_active ? 'false' : 'true'} />
                <button
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    coupon.is_active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
                  }`}
                >
                  {coupon.is_active ? 'Ativo' : 'Inativo'}
                </button>
              </form>
              <form action={deleteCoupon}>
                <input type="hidden" name="id" value={coupon.id} />
                <button className="text-xs text-red-400">Excluir</button>
              </form>
            </div>
          </div>
        ))}
        {(coupons ?? []).length === 0 && <p className="text-sm text-brand-muted">Nenhum cupom cadastrado ainda.</p>}
      </div>

      <div>
        <h2 className="mb-2 font-display font-semibold text-brand-gold">Novo cupom</h2>
        <form action={createCoupon} className="grid max-w-md gap-2 rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-4">
          <input name="code" required placeholder="Código (ex.: PROMO10)" className="input" />
          <select name="discount_type" className="input" defaultValue="percentage">
            <option value="percentage">Desconto percentual (%)</option>
            <option value="fixed">Desconto em valor fixo (R$)</option>
          </select>
          <input name="discount_value" type="number" step="0.01" required placeholder="Valor do desconto" className="input" />
          <input name="min_order" type="number" step="0.01" placeholder="Pedido mínimo (R$, opcional)" className="input" />
          <input name="max_uses" type="number" placeholder="Limite de usos (opcional)" className="input" />
          <label className="text-sm text-brand-muted">
            Validade (opcional)
            <input name="expires_at" type="datetime-local" className="input mt-1" />
          </label>
          <button className="btn-primary">Criar cupom</button>
        </form>
      </div>
    </div>
  );
}
