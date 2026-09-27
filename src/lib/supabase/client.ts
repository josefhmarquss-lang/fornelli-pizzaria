'use client';

/**
 * Cliente Supabase para uso no navegador (Client Components).
 * Usa a chave pública (anon). Toda leitura/escrita passa pelas policies de
 * RLS definidas em supabase/migrations/0002_rls.sql — este cliente nunca
 * deve receber a service role key.
 */
import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/lib/types';

let browserClient: ReturnType<typeof createBrowserClient<Database>> | null = null;

export function createClient() {
  if (browserClient) return browserClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Configuração do Supabase ausente. Defina NEXT_PUBLIC_SUPABASE_URL e ' +
        'NEXT_PUBLIC_SUPABASE_ANON_KEY no arquivo .env.local (veja .env.example).'
    );
  }

  browserClient = createBrowserClient<Database>(url, anonKey);
  return browserClient;
}
