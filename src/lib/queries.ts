import { createServerSupabaseClient } from '@/lib/supabase/server';
import type {
  Category,
  Crust,
  DeliveryZone,
  Extra,
  Flavor,
  Product,
  ProductSize,
  StoreSettings,
} from '@/lib/types';

export interface ProductWithRelations extends Product {
  sizes: ProductSize[];
  flavors: Flavor[];
  removableIngredients: string[];
}

export interface MenuData {
  settings: StoreSettings;
  categories: Category[];
  productsByCategory: Record<string, ProductWithRelations[]>;
  crusts: Crust[];
  extras: Extra[];
  deliveryZones: DeliveryZone[];
}

/**
 * Carrega tudo que a página pública do cardápio precisa em poucas consultas.
 * Usa o client "server" (RLS com papel anon) — todas as tabelas envolvidas
 * têm policy de leitura pública para dados visíveis/disponíveis (ver
 * supabase/migrations/0002_rls.sql), então nenhuma linha oculta pelo admin
 * (categoria invisível, produto arquivado) vaza para o cliente.
 */
export async function getMenuData(): Promise<MenuData> {
  const supabase = createServerSupabaseClient();

  const [
    { data: settings, error: settingsError },
    { data: categories, error: categoriesError },
    { data: products, error: productsError },
    { data: sizes, error: sizesError },
    { data: flavors, error: flavorsError },
    { data: productFlavors, error: productFlavorsError },
    { data: removableIngredients, error: removableError },
    { data: crusts, error: crustsError },
    { data: extras, error: extrasError },
    { data: deliveryZones, error: zonesError },
  ] = await Promise.all([
    supabase.from('store_settings').select('*').eq('id', true).maybeSingle(),
    supabase.from('categories').select('*').eq('is_visible', true).order('sort_order'),
    supabase
      .from('products')
      .select('*')
      .eq('is_archived', false)
      .order('sort_order'),
    supabase.from('product_sizes').select('*').order('sort_order'),
    supabase.from('flavors').select('*').eq('is_available', true).order('sort_order'),
    supabase.from('product_flavors').select('product_id, flavor_id'),
    supabase.from('product_removable_ingredients').select('product_id, name'),
    supabase.from('crusts').select('*').eq('is_available', true).order('sort_order'),
    supabase.from('extras').select('*').eq('is_available', true).order('sort_order'),
    supabase.from('delivery_zones').select('*').eq('is_active', true).order('neighborhood'),
  ]);

  const firstError =
    settingsError ||
    categoriesError ||
    productsError ||
    sizesError ||
    flavorsError ||
    productFlavorsError ||
    removableError ||
    crustsError ||
    extrasError ||
    zonesError;
  if (firstError) {
    throw new Error(`Erro ao carregar cardápio: ${firstError.message}`);
  }

  const flavorsById = new Map((flavors ?? []).map((f) => [f.id, f]));
  const flavorIdsByProduct = new Map<string, string[]>();
  for (const pf of productFlavors ?? []) {
    const list = flavorIdsByProduct.get(pf.product_id) ?? [];
    list.push(pf.flavor_id);
    flavorIdsByProduct.set(pf.product_id, list);
  }

  const removableByProduct = new Map<string, string[]>();
  for (const r of removableIngredients ?? []) {
    const list = removableByProduct.get(r.product_id) ?? [];
    list.push(r.name);
    removableByProduct.set(r.product_id, list);
  }

  const sizesByProduct = new Map<string, ProductSize[]>();
  for (const s of sizes ?? []) {
    const list = sizesByProduct.get(s.product_id) ?? [];
    list.push(s);
    sizesByProduct.set(s.product_id, list);
  }

  const productsByCategory: Record<string, ProductWithRelations[]> = {};
  for (const p of products ?? []) {
    const enriched: ProductWithRelations = {
      ...p,
      sizes: sizesByProduct.get(p.id) ?? [],
      flavors: (flavorIdsByProduct.get(p.id) ?? [])
        .map((id) => flavorsById.get(id))
        .filter((f): f is Flavor => Boolean(f)),
      removableIngredients: removableByProduct.get(p.id) ?? [],
    };
    const key = p.category_id ?? 'sem-categoria';
    const list = productsByCategory[key] ?? [];
    list.push(enriched);
    productsByCategory[key] = list;
  }

  if (!settings) {
    throw new Error(
      'Configurações da loja não encontradas. Rode as migrations em supabase/migrations ' +
        'para criar a linha inicial de store_settings.'
    );
  }

  return {
    settings: settings as unknown as StoreSettings,
    categories: categories ?? [],
    productsByCategory,
    crusts: crusts ?? [],
    extras: extras ?? [],
    deliveryZones: deliveryZones ?? [],
  };
}
