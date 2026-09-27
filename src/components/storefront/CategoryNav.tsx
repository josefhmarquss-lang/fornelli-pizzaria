'use client';

import type { Category } from '@/lib/types';

export default function CategoryNav({
  categories,
  activeCategoryId,
  onSelect,
}: {
  categories: Category[];
  activeCategoryId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <nav
      id="cardapio"
      className="sticky top-[57px] z-30 -mx-4 overflow-x-auto border-b border-brand-goldSoft/10 bg-brand-bg/95 px-4 py-3 backdrop-blur"
    >
      <ul className="flex gap-2">
        {categories.map((cat) => (
          <li key={cat.id}>
            <button
              onClick={() => onSelect(cat.id)}
              className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition ${
                activeCategoryId === cat.id
                  ? 'border-brand-gold bg-brand-gold text-brand-bg'
                  : 'border-brand-goldSoft/20 text-brand-muted hover:border-brand-gold/60 hover:text-brand-cream'
              }`}
            >
              {cat.name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
