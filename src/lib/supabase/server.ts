import { cookies } from 'next/headers';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { Database } from '@/lib/types';

/**
 * Cliente Supabase para uso em Server Components, Route Handlers e Server
 * Actions, respeitando a sessão do usuário logado (cookies) e as policies
 * de RLS. Use este cliente para tudo que depende de "quem está logado"
 * (ex.: painel administrativo). Para operações que precisam ignorar RLS
 * (criação de pedidos, webhook de pagamento), use lib/supabase/admin.ts.
 */
export function createServerSupabaseClient() {
  const cookieStore = cookies();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Configuração do Supabase ausente. Defina NEXT_PUBLIC_SUPABASE_URL e ' +
        'NEXT_PUBLIC_SUPABASE_ANON_KEY no arquivo .env.local (veja .env.example).'
    );
  }

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value, ...options });
        } catch {
          // Chamado a partir de um Server Component (não é possível escrever
          // cookies fora de um Route Handler/Server Action); o middleware
          // cuida da renovação de sessão nesse caso.
        }
      },
      remove(name: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value: '', ...options });
        } catch {
          // idem acima
        }
      },
    },
  });
}
