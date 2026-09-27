'use client';

import { formatCentsToBRL } from '@/lib/pricing';
import type { ProductWithRelations } from '@/lib/queries';

export default function ProductCard({
  product,
  onSelect,
}: {
  product: ProductWithRelations;
  onSelect: () => void;
}) {
  const startingPriceCents =
    product.sizes.length > 0
      ? Math.min(...product.sizes.map((s) => s.promo_price_cents ?? s.price_cents))
      : (product.promo_price_cents ?? product.base_price_cents ?? 0);

  const hasPromo =
    product.sizes.length > 0
      ? product.sizes.some((s) => s.promo_price_cents != null)
      : product.promo_price_cents != null;

  const originalPriceCents =
    product.sizes.length > 0
      ? Math.min(...product.sizes.map((s) => s.price_cents))
      : (product.base_price_cents ?? 0);

  const unavailable = !product.is_available;

  return (
    <button
      onClick={onSelect}
      disabled={unavailable}
      className={`group flex gap-4 rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-3 text-left shadow-card transition hover:border-brand-gold/40 ${
        unavailable ? 'cursor-not-allowed opacity-50' : ''
      }`}
    >
      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-brand-surface2">
        {product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image_url} alt={product.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-3xl">🍕</div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display font-semibold text-brand-cream">{product.name}</h3>
            {product.is_demo && (
              <span className="rounded bg-brand-gold/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand-gold">
                Exemplo
              </span>
            )}
          </div>
          {product.description && (
            <p className="mt-1 line-clamp-2 text-xs text-brand-muted">{product.description}</p>
          )}
        </div>

        <div className="mt-2 flex items-baseline gap-2">
          {unavailable ? (
            <span className="text-sm font-semibold text-red-400">Indisponível no momento</span>
          ) : (
            <>
              {product.sizes.length > 0 && (
                <span className="text-xs text-brand-muted">a partir de</span>
              )}
              <span className="font-semibold text-brand-gold">
                {formatCentsToBRL(startingPriceCents)}
              </span>
              {hasPromo && (
                <span className="text-xs text-brand-muted line-through">
                  {formatCentsToBRL(originalPriceCents)}
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </button>
  );
}
