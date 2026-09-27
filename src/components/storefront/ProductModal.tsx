'use client';

import { useMemo, useState } from 'react';
import { computeLineTotal, formatCentsToBRL } from '@/lib/pricing';
import type { ProductWithRelations } from '@/lib/queries';
import type { Crust, Extra, HalfAndHalfRule } from '@/lib/types';
import type { CartItem } from '@/store/cart';
import { CheckIcon, XIcon } from '@/components/ui/Icons';

function uuid() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function ProductModal({
  product,
  crusts,
  extras,
  halfAndHalfRule,
  onClose,
  onAddToCart,
  editingItem,
}: {
  product: ProductWithRelations;
  crusts: Crust[];
  extras: Extra[];
  halfAndHalfRule: HalfAndHalfRule;
  onClose: () => void;
  onAddToCart: (item: CartItem) => void;
  editingItem?: CartItem | null;
}) {
  const [sizeId, setSizeId] = useState<string | null>(
    editingItem?.sizeId ?? product.sizes[0]?.id ?? null
  );
  const selectedSize = product.sizes.find((s) => s.id === sizeId) ?? null;
  const maxFlavors = selectedSize?.max_flavors ?? product.max_flavors_default ?? 1;

  const [selectedFlavorIds, setSelectedFlavorIds] = useState<string[]>(
    editingItem?.flavors.map((f) => f.flavorId) ?? []
  );
  const [crustId, setCrustId] = useState<string | null>(editingItem?.crustId ?? null);
  const [extraIds, setExtraIds] = useState<string[]>(
    editingItem?.extras.map((e) => e.extraId) ?? []
  );
  const [removedIngredients, setRemovedIngredients] = useState<string[]>(
    editingItem?.removedIngredients ?? []
  );
  const [notes, setNotes] = useState(editingItem?.notes ?? '');
  const [quantity, setQuantity] = useState(editingItem?.quantity ?? 1);
  const [error, setError] = useState<string | null>(null);

  const toggleFlavor = (flavorId: string) => {
    setError(null);
    setSelectedFlavorIds((prev) => {
      if (prev.includes(flavorId)) return prev.filter((id) => id !== flavorId);
      if (prev.length >= maxFlavors) {
        // Ao atingir o limite, substitui o primeiro sabor escolhido (comportamento
        // mais previsível do que simplesmente ignorar o clique).
        if (maxFlavors === 1) return [flavorId];
        return prev;
      }
      return [...prev, flavorId];
    });
  };

  const toggleExtra = (extraId: string) => {
    setExtraIds((prev) => (prev.includes(extraId) ? prev.filter((id) => id !== extraId) : [...prev, extraId]));
  };

  const toggleRemoved = (name: string) => {
    setRemovedIngredients((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
  };

  const selectedFlavors = useMemo(
    () =>
      selectedFlavorIds
        .map((id) => product.flavors.find((f) => f.id === id))
        .filter((f): f is NonNullable<typeof f> => Boolean(f)),
    [selectedFlavorIds, product.flavors]
  );

  const selectedCrust = crusts.find((c) => c.id === crustId) ?? null;
  const selectedExtras = extraIds
    .map((id) => extras.find((e) => e.id === id))
    .filter((e): e is Extra => Boolean(e));

  const sizePriceCents = selectedSize
    ? (selectedSize.promo_price_cents ?? selectedSize.price_cents)
    : (product.promo_price_cents ?? product.base_price_cents ?? 0);

  const breakdown = computeLineTotal({
    sizePriceCents,
    flavors: selectedFlavors.map((f) => ({ additional_price_cents: f.additional_price_cents })),
    halfAndHalfRule,
    crustPriceCents: selectedCrust?.price_cents ?? 0,
    extraPricesCents: selectedExtras.map((e) => e.price_cents),
    quantity,
  });

  const needsFlavorChoice = product.flavors.length > 0;
  const canSubmit =
    (!needsFlavorChoice || selectedFlavorIds.length > 0) && (product.sizes.length === 0 || sizeId);

  function handleSubmit() {
    if (!canSubmit) {
      setError(
        needsFlavorChoice && selectedFlavorIds.length === 0
          ? 'Escolha ao menos um sabor.'
          : 'Escolha um tamanho.'
      );
      return;
    }

    const item: CartItem = {
      cartItemId: editingItem?.cartItemId ?? uuid(),
      productId: product.id,
      productName: product.name,
      imageUrl: product.image_url,
      sizeId: selectedSize?.id ?? null,
      sizeName: selectedSize?.name ?? null,
      sizePriceCents,
      flavors: selectedFlavors.map((f) => ({
        flavorId: f.id,
        name: f.name,
        additionalPriceCents: f.additional_price_cents,
      })),
      crustId: selectedCrust?.id ?? null,
      crustName: selectedCrust?.name ?? null,
      crustPriceCents: selectedCrust?.price_cents ?? 0,
      extras: selectedExtras.map((e) => ({ extraId: e.id, name: e.name, priceCents: e.price_cents })),
      removedIngredients,
      notes,
      quantity,
      unitPriceCentsPreview: breakdown.unitPriceCents,
      totalPriceCentsPreview: breakdown.totalPriceCents,
    };

    onAddToCart(item);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-brand-surface p-5 shadow-card sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-brand-cream">{product.name}</h2>
            {product.description && <p className="mt-1 text-sm text-brand-muted">{product.description}</p>}
          </div>
          <button onClick={onClose} className="rounded-full p-1 text-brand-muted hover:text-brand-cream" aria-label="Fechar">
            <XIcon className="h-6 w-6" />
          </button>
        </div>

        {product.sizes.length > 0 && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-brand-gold">1. Escolha o tamanho</h3>
            <div className="space-y-2">
              {product.sizes.map((size) => (
                <label
                  key={size.id}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                    sizeId === size.id ? 'border-brand-gold bg-brand-gold/10' : 'border-brand-goldSoft/15'
                  } ${!size.is_available ? 'cursor-not-allowed opacity-40' : ''}`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="size"
                      disabled={!size.is_available}
                      checked={sizeId === size.id}
                      onChange={() => {
                        setSizeId(size.id);
                        setSelectedFlavorIds((prev) => prev.slice(0, size.max_flavors));
                      }}
                    />
                    {size.name}
                    {size.max_flavors > 1 && (
                      <span className="text-xs text-brand-muted">(até {size.max_flavors} sabores)</span>
                    )}
                  </span>
                  <span className="font-semibold text-brand-cream">
                    {formatCentsToBRL(size.promo_price_cents ?? size.price_cents)}
                  </span>
                </label>
              ))}
            </div>
          </section>
        )}

        {needsFlavorChoice && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-brand-gold">
              {maxFlavors > 1 ? `2. Escolha até ${maxFlavors} sabores` : '2. Escolha o sabor'}
            </h3>
            <div className="space-y-2">
              {product.flavors.map((flavor) => {
                const checked = selectedFlavorIds.includes(flavor.id);
                return (
                  <label
                    key={flavor.id}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                      checked ? 'border-brand-gold bg-brand-gold/10' : 'border-brand-goldSoft/15'
                    } ${!flavor.is_available ? 'cursor-not-allowed opacity-40' : ''}`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type={maxFlavors > 1 ? 'checkbox' : 'radio'}
                        name="flavor"
                        disabled={!flavor.is_available}
                        checked={checked}
                        onChange={() => toggleFlavor(flavor.id)}
                      />
                      {flavor.name}
                    </span>
                    {flavor.additional_price_cents > 0 && (
                      <span className="text-xs text-brand-muted">
                        +{formatCentsToBRL(flavor.additional_price_cents)}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            {maxFlavors > 1 && (
              <p className="mt-1 text-xs text-brand-muted">
                Regra de preço para meio a meio: {halfAndHalfRuleLabel(halfAndHalfRule)}.
              </p>
            )}
          </section>
        )}

        {product.is_pizza && crusts.length > 0 && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-brand-gold">3. Borda</h3>
            <div className="space-y-2">
              <label
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                  crustId === null ? 'border-brand-gold bg-brand-gold/10' : 'border-brand-goldSoft/15'
                }`}
              >
                <span className="flex items-center gap-2">
                  <input type="radio" name="crust" checked={crustId === null} onChange={() => setCrustId(null)} />
                  Sem borda especial
                </span>
              </label>
              {crusts.map((crust) => (
                <label
                  key={crust.id}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                    crustId === crust.id ? 'border-brand-gold bg-brand-gold/10' : 'border-brand-goldSoft/15'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input type="radio" name="crust" checked={crustId === crust.id} onChange={() => setCrustId(crust.id)} />
                    {crust.name}
                  </span>
                  {crust.price_cents > 0 && (
                    <span className="text-xs text-brand-muted">+{formatCentsToBRL(crust.price_cents)}</span>
                  )}
                </label>
              ))}
            </div>
          </section>
        )}

        {extras.length > 0 && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-brand-gold">Adicionais</h3>
            <div className="grid grid-cols-2 gap-2">
              {extras.map((extra) => {
                const checked = extraIds.includes(extra.id);
                return (
                  <label
                    key={extra.id}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                      checked ? 'border-brand-gold bg-brand-gold/10' : 'border-brand-goldSoft/15'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={checked} onChange={() => toggleExtra(extra.id)} />
                      {extra.name}
                    </span>
                    {extra.price_cents > 0 && <span>+{formatCentsToBRL(extra.price_cents)}</span>}
                  </label>
                );
              })}
            </div>
          </section>
        )}

        {product.removableIngredients.length > 0 && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-brand-gold">Remover ingredientes</h3>
            <div className="grid grid-cols-2 gap-2">
              {product.removableIngredients.map((name) => (
                <label key={name} className="flex items-center gap-2 text-xs text-brand-muted">
                  <input
                    type="checkbox"
                    checked={removedIngredients.includes(name)}
                    onChange={() => toggleRemoved(name)}
                  />
                  Sem {name}
                </label>
              ))}
            </div>
          </section>
        )}

        <section className="mt-5">
          <h3 className="mb-2 text-sm font-semibold text-brand-gold">Alguma observação?</h3>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, 200))}
            placeholder="Ex.: capricha no molho de cenoura"
            rows={2}
            className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream placeholder:text-brand-muted/60"
          />
        </section>

        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

        <div className="mt-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 rounded-full border border-brand-goldSoft/20 px-3 py-1.5">
            <button
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="text-lg font-bold text-brand-cream"
              aria-label="Diminuir quantidade"
            >
              −
            </button>
            <span className="w-6 text-center font-semibold text-brand-cream">{quantity}</span>
            <button
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              className="text-lg font-bold text-brand-cream"
              aria-label="Aumentar quantidade"
            >
              +
            </button>
          </div>

          <button
            onClick={handleSubmit}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-red px-6 py-3 font-bold text-white shadow-card transition hover:bg-brand-redDark"
          >
            <CheckIcon className="h-5 w-5" />
            Adicionar · {formatCentsToBRL(breakdown.totalPriceCents)}
          </button>
        </div>
      </div>
    </div>
  );
}

function halfAndHalfRuleLabel(rule: HalfAndHalfRule) {
  if (rule === 'sum') return 'soma dos sabores';
  if (rule === 'average') return 'média entre os sabores';
  return 'maior preço entre os sabores';
}
