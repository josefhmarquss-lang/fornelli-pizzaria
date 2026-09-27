'use client';

import { useCartStore } from '@/store/cart';
import { ShoppingCartIcon, PizzaLogoIcon } from '@/components/ui/Icons';

export default function Header({
  storeName,
  logoUrl,
  onOpenCart,
}: {
  storeName: string;
  logoUrl: string | null;
  onOpenCart: () => void;
}) {
  const itemCount = useCartStore((s) => s.items.reduce((acc, i) => acc + i.quantity, 0));

  return (
    <header className="sticky top-0 z-40 border-b border-brand-goldSoft/10 bg-brand-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={storeName} className="h-10 w-10 rounded-full object-cover" />
          ) : (
            <PizzaLogoIcon className="h-9 w-9 text-brand-gold" />
          )}
          <span className="font-display text-lg font-bold tracking-wide text-brand-cream sm:text-xl">
            {storeName}
          </span>
        </div>

        <button
          onClick={onOpenCart}
          className="relative flex items-center gap-2 rounded-full bg-brand-red px-4 py-2 text-sm font-semibold text-white shadow-card transition hover:bg-brand-redDark"
          aria-label="Abrir carrinho"
        >
          <ShoppingCartIcon className="h-5 w-5" />
          <span className="hidden sm:inline">Carrinho</span>
          {itemCount > 0 && (
            <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-brand-gold text-xs font-bold text-brand-bg">
              {itemCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
