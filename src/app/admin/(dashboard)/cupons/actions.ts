'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '').trim();
}

export async function createCoupon(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const discountType = str(formData, 'discount_type') as 'percentage' | 'fixed';
  const rawValue = Number(str(formData, 'discount_value').replace(',', '.'));
  const discountValue = discountType === 'fixed' ? Math.round(rawValue * 100) : Math.round(rawValue);
  const minOrder = Number(str(formData, 'min_order').replace(',', '.') || '0');
  const maxUsesRaw = str(formData, 'max_uses');

  await supabase.from('coupons').insert({
    code: str(formData, 'code').toUpperCase(),
    discount_type: discountType,
    discount_value: discountValue,
    min_order_cents: Math.round(minOrder * 100),
    max_uses: maxUsesRaw ? Number(maxUsesRaw) : null,
    expires_at: str(formData, 'expires_at') || null,
    is_active: true,
  });
  revalidatePath('/admin/cupons');
}

export async function toggleCoupon(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase
    .from('coupons')
    .update({ is_active: str(formData, 'is_active') === 'true' })
    .eq('id', str(formData, 'id'));
  revalidatePath('/admin/cupons');
}

export async function deleteCoupon(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('coupons').delete().eq('id', str(formData, 'id'));
  revalidatePath('/admin/cupons');
}
