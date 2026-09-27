'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <AdminLoginForm />
    </Suspense>
  );
}

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });

    if (signInError) {
      setError('E-mail ou senha inválidos.');
      setLoading(false);
      return;
    }

    // Confirma que este usuário realmente é um admin cadastrado antes de
    // deixá-lo entrar no painel (evita logar com uma conta comum do Supabase
    // Auth que não tenha sido registrada em public.admins).
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: adminRow } = await supabase
      .from('admins')
      .select('user_id')
      .eq('user_id', user?.id ?? '')
      .maybeSingle();

    if (!adminRow) {
      await supabase.auth.signOut();
      setError('Este usuário não tem acesso ao painel administrativo.');
      setLoading(false);
      return;
    }

    const redirectTo = searchParams.get('redirectTo') || '/admin';
    router.push(redirectTo);
    router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-bg px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-8 shadow-card"
      >
        <h1 className="mb-1 font-display text-2xl font-bold text-brand-cream">Painel administrativo</h1>
        <p className="mb-6 text-sm text-brand-muted">Fornelli Pizzaria</p>

        <label className="mb-1 block text-sm font-semibold text-brand-gold">E-mail</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-4 w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
        />

        <label className="mb-1 block text-sm font-semibold text-brand-gold">Senha</label>
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-4 w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
        />

        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-full bg-brand-red py-3 font-bold text-white shadow-card transition hover:bg-brand-redDark disabled:opacity-50"
        >
          {loading ? 'Entrando...' : 'Entrar'}
        </button>

        <p className="mt-4 text-xs text-brand-muted">
          O primeiro administrador é criado com o script <code>npm run create-admin</code> (veja o README).
        </p>
      </form>
    </div>
  );
}
