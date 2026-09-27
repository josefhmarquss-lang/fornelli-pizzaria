import { redirect } from 'next/navigation';
import { getCurrentAdmin } from '@/lib/auth';
import Sidebar from '@/components/admin/Sidebar';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Este layout vive no route group (dashboard), então NÃO se aplica a
  // /admin/login (evitando qualquer risco de loop de redirecionamento).
  // Camadas de proteção, da mais externa para a mais interna:
  //   1. src/middleware.ts — barra /admin/** sem sessão antes de renderizar.
  //   2. Este layout — exige que o usuário logado esteja em public.admins.
  //   3. RLS no banco (public.is_admin()) — mesmo que 1 e 2 falhem, o banco
  //      recusa qualquer leitura/escrita administrativa de quem não é admin.
  const current = await getCurrentAdmin();

  if (!current) {
    redirect('/admin/login');
  }

  return (
    <div className="flex min-h-screen bg-brand-bg text-brand-cream">
      <Sidebar email={current.email} />
      <main className="flex-1 overflow-y-auto p-6">{children}</main>
    </div>
  );
}
