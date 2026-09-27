'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { uploadImageIfPresent } from '@/lib/supabase/storage';
import type { PaymentMethod } from '@/lib/types';

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '').trim();
}
function centsFromReais(value: string): number {
  const n = Number(value.replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function revalidate() {
  revalidatePath('/admin/configuracoes');
  revalidatePath('/');
}

export async function updateGeneralSettings(formData: FormData) {
  const supabase = createServerSupabaseClient();

  // Se uma foto foi enviada pelo botão de upload, ela tem prioridade sobre o
  // campo de URL manual (que fica como alternativa para quem já tem um link).
  const [logoUpload, bannerUpload] = await Promise.all([
    uploadImageIfPresent(supabase, formData, 'logo_file', 'store'),
    uploadImageIfPresent(supabase, formData, 'banner_file', 'store'),
  ]);
  if (logoUpload.error) throw new Error(logoUpload.error);
  if (bannerUpload.error) throw new Error(bannerUpload.error);

  await supabase
    .from('store_settings')
    .update({
      name: str(formData, 'name'),
      description: str(formData, 'description'),
      logo_url: logoUpload.url ?? (str(formData, 'logo_url') || null),
      banner_url: bannerUpload.url ?? (str(formData, 'banner_url') || null),
      phone: str(formData, 'phone'),
      whatsapp: str(formData, 'whatsapp'),
      address_street: str(formData, 'address_street'),
      address_neighborhood: str(formData, 'address_neighborhood'),
      address_city: str(formData, 'address_city'),
      address_state: str(formData, 'address_state'),
      address_zip: str(formData, 'address_zip'),
      avg_prep_minutes: Number(str(formData, 'avg_prep_minutes') || '0'),
      avg_delivery_minutes: Number(str(formData, 'avg_delivery_minutes') || '0'),
      min_order_cents: centsFromReais(str(formData, 'min_order') || '0'),
      free_delivery_min_cents: str(formData, 'free_delivery_min')
        ? centsFromReais(str(formData, 'free_delivery_min'))
        : null,
      allow_scheduled_orders: formData.get('allow_scheduled_orders') === 'on',
      cancellation_policy: str(formData, 'cancellation_policy') || null,
      half_and_half_price_rule: str(formData, 'half_and_half_price_rule') as any,
    })
    .eq('id', true);
  revalidate();
}

export async function updateStoreStatus(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase
    .from('store_settings')
    .update({ store_status: str(formData, 'store_status') })
    .eq('id', true);
  revalidate();
}

export async function updatePaymentMethods(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const methods: Record<PaymentMethod, boolean> = {
    pix: formData.get('pix') === 'on',
    credit_card: formData.get('credit_card') === 'on',
    cash_on_delivery: formData.get('cash_on_delivery') === 'on',
    card_on_delivery: formData.get('card_on_delivery') === 'on',
  };
  await supabase.from('store_settings').update({ payment_methods: methods }).eq('id', true);
  revalidate();
}

export async function updateBusinessHours(formData: FormData) {
  const supabase = createServerSupabaseClient();
  const hours = [];
  for (let day = 0; day < 7; day++) {
    hours.push({
      day,
      open: str(formData, `open_${day}`) || '18:00',
      close: str(formData, `close_${day}`) || '23:00',
      closed: formData.get(`closed_${day}`) === 'on',
    });
  }
  await supabase.from('store_settings').update({ business_hours: hours }).eq('id', true);
  revalidate();
}

export async function createDeliveryZone(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('delivery_zones').insert({
    neighborhood: str(formData, 'neighborhood'),
    fee_cents: centsFromReais(str(formData, 'fee') || '0'),
    estimated_minutes: str(formData, 'estimated_minutes') ? Number(str(formData, 'estimated_minutes')) : null,
  });
  revalidate();
}

export async function deleteDeliveryZone(formData: FormData) {
  const supabase = createServerSupabaseClient();
  await supabase.from('delivery_zones').delete().eq('id', str(formData, 'id'));
  revalidate();
}
