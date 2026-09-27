import 'server-only';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types';

/**
 * Cliente Supabase com a SERVICE ROLE KEY — ignora RLS completamente.
 *
 * ATENÇÃO: só pode ser importado por código que roda no servidor (route
 * handlers em src/app/api/**, scripts em scripts/**). O pacote "server-only"
 * garante um erro de build caso este arquivo seja importado por engano em
 * um Client Component. NUNCA importe este arquivo em componentes com a
 * diretiva "use client", nem exponha SUPABASE_SERVICE_ROLE_KEY como
 * NEXT_PUBLIC_*.
 *
 * Usos legítimos:
 *  - POST /api/orders: recalcular preços e criar o pedido de forma atômica.
 *  - Webhook do Mercado Pago: atualizar status de pagamento com segurança.
 *  - Consulta de acompanhamento de pedido por tracking_token.
 *  - Scripts administrativos (scripts/seed.ts, scripts/create-admin.ts).
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Configuração do Supabase (service role) ausente. Defina ' +
        'NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente do servidor.'
    );
  }

  return createSupabaseClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
