/**
 * Cria o PRIMEIRO administrador do painel de forma segura, sem precisar de
 * senha fixa no código nem de acesso público a nenhuma rota.
 *
 * Uso:
 *   npm run create-admin -- --email=dono@fornellipizzaria.com.br --password="SenhaForte123!" --name="Nome do dono"
 *
 * O script usa a SUPABASE_SERVICE_ROLE_KEY (definida apenas no seu .env.local,
 * nunca commitada) para:
 *   1. Criar o usuário no Supabase Auth (ou reaproveitar se já existir).
 *   2. Inserir a linha correspondente em public.admins.
 *
 * Depois de rodar isso uma vez, use a tela normal de login em /admin/login.
 * Para criar admins adicionais, rode o script de novo com outro e-mail, ou
 * insira manualmente em public.admins pelo SQL editor do Supabase (apenas
 * quem já é admin/tem acesso ao banco deve fazer isso).
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found?.slice(prefix.length);
}

async function main() {
  const email = getArg('email');
  const password = getArg('password');
  const name = getArg('name') ?? null;

  if (!email || !password) {
    console.error('Uso: npm run create-admin -- --email=voce@exemplo.com --password="SenhaForte123!" [--name="Seu nome"]');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('A senha deve ter pelo menos 8 caracteres.');
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    console.error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local antes de rodar este script.');
    process.exit(1);
  }

  const supabase = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  console.log(`Criando/localizando usuário ${email}...`);
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  let userId: string;

  if (createError) {
    if (createError.message.toLowerCase().includes('already registered')) {
      const { data: list } = await supabase.auth.admin.listUsers();
      const existing = list?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
      if (!existing) {
        console.error('Usuário já existe mas não foi possível localizá-lo:', createError.message);
        process.exit(1);
      }
      userId = existing.id;
      console.log('Usuário já existia no Supabase Auth — reaproveitando.');
    } else {
      console.error('Erro ao criar usuário:', createError.message);
      process.exit(1);
    }
  } else {
    userId = created.user.id;
    console.log('Usuário criado no Supabase Auth.');
  }

  const { error: adminError } = await supabase
    .from('admins')
    .upsert({ user_id: userId, full_name: name, role: 'owner' }, { onConflict: 'user_id' });

  if (adminError) {
    console.error('Erro ao registrar admin:', adminError.message);
    process.exit(1);
  }

  console.log(`✅ ${email} agora é administrador (role: owner). Acesse /admin/login para entrar.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
