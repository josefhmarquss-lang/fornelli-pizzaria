'use client';

import { useMemo, useState } from 'react';
import type { MenuData, ProductWithRelations } from '@/lib/queries';
import Header from './Header';
import Hero from './Hero';
import CategoryNav from './CategoryNav';
import ProductCard from './ProductCard';
import ProductModal from './ProductModal';
import CartDrawer from './CartDrawer';
import WhatsappButton from './WhatsappButton';
import Footer from './Footer';
import { useCartStore } from '@/store/cart';
import type { CartItem } from '@/store/cart';

export default function Storefront({ menu }: { menu: MenuData }) {
  const { settings, categories, productsByCategory, crusts, extras, deliveryZones } = menu;
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(categories[0]?.id ?? null);
  const [selectedProduct, setSelectedProduct] = useState<ProductWithRelations | null>(null);
  const [editingCartItemId, setEditingCartItemId] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const { addItem, updateItem, items } = useCartStore();

  const storeClosed = settings.store_status !== 'open';

  const editingItem = useMemo(
    () => items.find((i) => i.cartItemId === editingCartItemId) ?? null,
    [items, editingCartItemId]
  );

  function handleSelectCategory(id: string) {
    setActiveCategoryId(id);
    document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleAddToCart(item: CartItem) {
    if (editingCartItemId) {
      updateItem(editingCartItemId, item);
    } else {
      addItem(item);
    }
    setSelectedProduct(null);
    setEditingCartItemId(null);
  }

  return (
    <div className="min-h-screen">
      <Header storeName={settings.name} logoUrl={settings.logo_url} onOpenCart={() => setCartOpen(true)} />
      <Hero settings={settings} />

      {storeClosed && (
        <div className="mx-auto mt-4 max-w-6xl px-4">
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {settings.store_status === 'temporarily_unavailable'
              ? 'Estamos temporariamente indisponíveis no momento.'
              : 'Estamos fechados no momento.'}{' '}
            {settings.allow_scheduled_orders
              ? 'Você ainda pode navegar pelo cardápio e agendar seu pedido.'
              : 'Volte durante nosso horário de funcionamento para pedir.'}
          </div>
        </div>
      )}

      <div className="mx-auto max-w-6xl px-4">
        <CategoryNav categories={categories} activeCategoryId={activeCategoryId} onSelect={handleSelectCategory} />

        <div className="space-y-10 py-6">
          {categories.map((cat) => {
            const products = productsByCategory[cat.id] ?? [];
            if (products.length === 0) return null;
            return (
              <section key={cat.id} id={`cat-${cat.id}`}>
                <h2 className="mb-3 font-display text-xl font-bold text-brand-cream">{cat.name}</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onSelect={() => {
                        if (!storeClosed || settings.allow_scheduled_orders) {
                          setSelectedProduct(product);
                        }
                      }}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <Footer settings={settings} />

      <WhatsappButton whatsapp={settings.whatsapp} storeName={settings.name} />

      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          crusts={crusts}
          extras={extras}
          halfAndHalfRule={settings.half_and_half_price_rule}
          editingItem={editingItem}
          onClose={() => {
            setSelectedProduct(null);
            setEditingCartItemId(null);
          }}
          onAddToCart={handleAddToCart}
        />
      )}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        settings={settings}
        deliveryZones={deliveryZones}
        onEditItem={(cartItemId) => {
          const item = items.find((i) => i.cartItemId === cartItemId);
          const product = item
            ? Object.values(productsByCategory)
                .flat()
                .find((p) => p.id === item.productId)
            : null;
          if (item && product) {
            setEditingCartItemId(cartItemId);
            setSelectedProduct(product);
            setCartOpen(false);
          }
        }}
      />
    </div>
  );
}
