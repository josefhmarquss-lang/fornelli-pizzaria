'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const LINKS = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/pedidos', label: 'Pedidos' },
  { href: '/admin/cardapio', label: 'Cardápio' },
  { href: '/admin/cardapio/categorias', label: 'Categorias' },
  { href: '/admin/cupons', label: 'Cupons' },
  { href: '/admin/configuracoes', label: 'Configurações' },
];

export default function Sidebar({ email }: { email: string | null }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/admin/login');
    router.refresh();
  }

  return (
    <aside className="flex h-screen w-56 shrink-0 flex-col border-r border-brand-goldSoft/10 bg-brand-surface px-3 py-5">
      <div className="mb-6 px-2">
        <p className="font-display text-lg font-bold text-brand-cream">Fornelli</p>
        <p className="text-xs text-brand-muted">Painel administrativo</p>
      </div>

      <nav className="flex-1 space-y-1">
        {LINKS.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`block rounded-lg px-3 py-2 text-sm font-medium ${
                active ? 'bg-brand-gold/15 text-brand-gold' : 'text-brand-muted hover:bg-brand-surface2 hover:text-brand-cream'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-brand-goldSoft/10 pt-3 text-xs text-brand-muted">
        {email && <p className="mb-2 truncate">{email}</p>}
        <button onClick={handleLogout} className="font-semibold text-red-400 hover:text-red-300">
          Sair
        </button>
      </div>
    </aside>
  );
}
