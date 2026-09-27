import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Admin } from '@/lib/types';

/**
 * Retorna o admin logado (linha de public.admins) ou null. Usado por Server
 * Components do painel para decidir o que renderizar. A garantia de
 * segurança real, no entanto, vem das policies de RLS (public.is_admin()) —
 * mesmo que esta função tivesse um bug, o banco recusaria updates/selects
 * de quem não está em public.admins.
 */
export async function getCurrentAdmin(): Promise<{ admin: Admin; email: string | null } | null> {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: admin } = await supabase.from('admins').select('*').eq('user_id', user.id).maybeSingle();
  if (!admin) return null;

  return { admin: admin as Admin, email: user.email ?? null };
}
