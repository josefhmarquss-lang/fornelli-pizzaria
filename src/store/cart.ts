'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Estado do carrinho — persistido em localStorage para sobreviver a
 * navegação entre categorias e recarregamentos de página, conforme exigido
 * pelo projeto ("O carrinho deve persistir durante a navegação").
 *
 * Preços aqui são só uma PRÉVIA para a UI. O servidor sempre recalcula tudo
 * a partir do banco antes de criar o pedido (src/app/api/orders/route.ts),
 * então nada aqui é fonte de verdade financeira.
 */

export interface CartItemFlavor {
  flavorId: string;
  name: string;
  additionalPriceCents: number;
}

export interface CartItemExtra {
  extraId: string;
  name: string;
  priceCents: number;
}

export interface CartItem {
  cartItemId: string; // id local (uuid), só para manipular a lista no cliente
  productId: string;
  productName: string;
  imageUrl: string | null;
  sizeId: string | null;
  sizeName: string | null;
  sizePriceCents: number; // ou base_price_cents para produtos simples
  flavors: CartItemFlavor[];
  crustId: string | null;
  crustName: string | null;
  crustPriceCents: number;
  extras: CartItemExtra[];
  removedIngredients: string[];
  notes: string;
  quantity: number;
  unitPriceCentsPreview: number;
  totalPriceCentsPreview: number;
}

interface CartState {
  items: CartItem[];
  couponCode: string | null;
  addItem: (item: CartItem) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  removeItem: (cartItemId: string) => void;
  updateItem: (cartItemId: string, item: CartItem) => void;
  setCoupon: (code: string | null) => void;
  clear: () => void;
  subtotalCents: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      couponCode: null,
      addItem: (item) => set((state) => ({ items: [...state.items, item] })),
      updateQuantity: (cartItemId, quantity) =>
        set((state) => ({
          items: state.items
            .map((it) =>
              it.cartItemId === cartItemId
                ? {
                    ...it,
                    quantity,
                    totalPriceCentsPreview: it.unitPriceCentsPreview * quantity,
                  }
                : it
            )
            .filter((it) => it.quantity > 0),
        })),
      removeItem: (cartItemId) =>
        set((state) => ({ items: state.items.filter((it) => it.cartItemId !== cartItemId) })),
      updateItem: (cartItemId, item) =>
        set((state) => ({
          items: state.items.map((it) => (it.cartItemId === cartItemId ? item : it)),
        })),
      setCoupon: (code) => set({ couponCode: code }),
      clear: () => set({ items: [], couponCode: null }),
      subtotalCents: () => get().items.reduce((acc, it) => acc + it.totalPriceCentsPreview, 0),
    }),
    { name: 'fornelli-cart' }
  )
);
