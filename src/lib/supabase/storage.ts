import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types';

const BUCKET = 'uploads';
const MAX_BYTES = 8 * 1024 * 1024; // 8MB
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/**
 * Envia uma imagem enviada pelo formulário (File) para o bucket público
 * "uploads" do Supabase Storage e devolve a URL pública, ou null se nenhum
 * arquivo válido foi enviado (nesse caso o chamador deve manter a URL atual).
 *
 * Usa o client autenticado da sessão do admin (não a service role) — a
 * permissão de escrita é garantida pelas policies de storage.objects em
 * supabase/migrations/0004_storage.sql (só quem tem linha em public.admins
 * consegue enviar).
 */
export async function uploadImageIfPresent(
  supabase: SupabaseClient<Database>,
  formData: FormData,
  fieldName: string,
  pathPrefix: string
): Promise<{ url: string | null; error: string | null }> {
  const file = formData.get(fieldName);
  if (!(file instanceof File) || file.size === 0) {
    return { url: null, error: null };
  }
  if (file.size > MAX_BYTES) {
    return { url: null, error: 'Imagem muito grande (máximo 8MB).' };
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return { url: null, error: 'Formato não suportado. Use JPG, PNG, WEBP ou GIF.' };
  }

  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${pathPrefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (uploadError) {
    return { url: null, error: `Falha ao enviar imagem: ${uploadError.message}` };
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return { url: data.publicUrl, error: null };
}
