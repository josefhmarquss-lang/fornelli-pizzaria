'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { uploadImageIfPresent } from '@/lib/supabase/storage';

/**
 * Server Actions do Cardápio. Todas usam o client autenticado do admin
 * (cookies da sessão), então cada gravação passa pelas policies de RLS
 * "*_admin_write/update/delete" — um usuário sem linha em public.admins tem
 * a escrita recusada pelo banco mesmo que, por algum bug de UI, consiga
 * chamar esta action diretamente.
 */

function revalidateMenu() {
  revalidatePath('/admin/cardapio');
  revalidatePath('/admin/cardapio/categorias');
  revalidatePath('/'); // cardápio público deve refletir na hora
}

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '').trim();
}
function numOrNull(formData: FormData, key: string): number | null {
  const v = str(formData, key);
  return v === '' ? null : Math.round(Number(v.replace(',', '.')) * 100);
}
function bool(formData: FormData, key: string): boolean {
  return formData.get(key) === 'on' || formData.get(key) === 'true';
}

// ---------------------------------------------------------------------------
// Categorias
// ---------------------------------------------------------------------------
export async function createCategory(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const name = str(formData, 'name');
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  await supabase.from('categories').insert({ name, slug: `${slug}-${Date.now().toString(36)}` });
  revalidateMenu();
}

export async function updateCategory(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const id = str(formData, 'id');
  await supabase
    .from('categories')
    .update({
      name: str(formData, 'name'),
      image_url: str(formData, 'image_url') || null,
      is_visible: bool(formData, 'is_visible'),
      sort_order: Number(str(formData, 'sort_order') || '0'),
    })
    .eq('id', id);
  revalidateMenu();
}

export async function deleteCategory(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('categories').delete().eq('id', str(formData, 'id'));
  revalidateMenu();
}

// ---------------------------------------------------------------------------
// Produtos
// ---------------------------------------------------------------------------
export async function createProduct(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const upload = await uploadImageIfPresent(supabase, formData, 'image_file', 'products');
  if (upload.error) throw new Error(upload.error);
  await supabase.from('products').insert({
    category_id: str(formData, 'category_id') || null,
    name: str(formData, 'name'),
    description: str(formData, 'description') || null,
    image_url: upload.url ?? (str(formData, 'image_url') || null),
    is_pizza: bool(formData, 'is_pizza'),
    allow_half_and_half: bool(formData, 'allow_half_and_half'),
    max_flavors_default: Number(str(formData, 'max_flavors_default') || '1'),
    base_price_cents: numOrNull(formData, 'base_price'),
    is_available: true,
    is_demo: false,
  });
  revalidateMenu();
}

export async function updateProduct(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const id = str(formData, 'id');
  const upload = await uploadImageIfPresent(supabase, formData, 'image_file', 'products');
  if (upload.error) throw new Error(upload.error);
  await supabase
    .from('products')
    .update({
      category_id: str(formData, 'category_id') || null,
      name: str(formData, 'name'),
      description: str(formData, 'description') || null,
      image_url: upload.url ?? (str(formData, 'image_url') || null),
      is_pizza: bool(formData, 'is_pizza'),
      allow_half_and_half: bool(formData, 'allow_half_and_half'),
      max_flavors_default: Number(str(formData, 'max_flavors_default') || '1'),
      base_price_cents: numOrNull(formData, 'base_price'),
      promo_price_cents: numOrNull(formData, 'promo_price'),
      is_featured: bool(formData, 'is_featured'),
    })
    .eq('id', id);
  revalidateMenu();
}

export async function toggleProductAvailability(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase
    .from('products')
    .update({ is_available: bool(formData, 'is_available') })
    .eq('id', str(formData, 'id'));
  revalidateMenu();
}

export async function archiveProduct(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('products').update({ is_archived: true }).eq('id', str(formData, 'id'));
  revalidateMenu();
}

// ---------------------------------------------------------------------------
// Tamanhos
// ---------------------------------------------------------------------------
export async function createSize(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('product_sizes').insert({
    product_id: str(formData, 'product_id'),
    name: str(formData, 'name'),
    price_cents: numOrNull(formData, 'price') ?? 0,
    max_flavors: Number(str(formData, 'max_flavors') || '1'),
  });
  revalidateMenu();
}

export async function deleteSize(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('product_sizes').delete().eq('id', str(formData, 'id'));
  revalidateMenu();
}

// ---------------------------------------------------------------------------
// Sabores
// ---------------------------------------------------------------------------
export async function createFlavor(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('flavors').insert({
    name: str(formData, 'name'),
    additional_price_cents: numOrNull(formData, 'additional_price') ?? 0,
    category: str(formData, 'category') || null,
  });
  revalidateMenu();
}

export async function deleteFlavor(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('flavors').delete().eq('id', str(formData, 'id'));
  revalidateMenu();
}

export async function toggleProductFlavor(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const productId = str(formData, 'product_id');
  const flavorId = str(formData, 'flavor_id');
  const linked = bool(formData, 'linked');
  if (linked) {
    await supabase.from('product_flavors').insert({ product_id: productId, flavor_id: flavorId });
  } else {
    await supabase.from('product_flavors').delete().eq('product_id', productId).eq('flavor_id', flavorId);
  }
  revalidateMenu();
}

// ---------------------------------------------------------------------------
// Bordas
// ---------------------------------------------------------------------------
export async function createCrust(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('crusts').insert({
    name: str(formData, 'name'),
    price_cents: numOrNull(formData, 'price') ?? 0,
  });
  revalidateMenu();
}

export async function deleteCrust(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('crusts').delete().eq('id', str(formData, 'id'));
  revalidateMenu();
}

// ---------------------------------------------------------------------------
// Adicionais
// ---------------------------------------------------------------------------
export async function createExtra(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('extras').insert({
    name: str(formData, 'name'),
    price_cents: numOrNull(formData, 'price') ?? 0,
  });
  revalidateMenu();
}

export async function deleteExtra(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('extras').delete().eq('id', str(formData, 'id'));
  revalidateMenu();
}

// ---------------------------------------------------------------------------
// Ingredientes removíveis
// ---------------------------------------------------------------------------
export async function addRemovableIngredient(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('product_removable_ingredients').insert({
    product_id: str(formData, 'product_id'),
    name: str(formData, 'name'),
  });
  revalidateMenu();
}

export async function removeRemovableIngredient(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('product_removable_ingredients').delete().eq('id', str(formData, 'id'));
  revalidateMenu();
}
