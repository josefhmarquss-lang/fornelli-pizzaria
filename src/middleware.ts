import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';

/**
 * Middleware responsável por:
 *  1. Renovar a sessão do Supabase Auth em cada requisição (necessário com
 *     @supabase/ssr para o login persistir corretamente entre navegações).
 *  2. Proteger TODAS as rotas /admin/** no nível de servidor: sem uma sessão
 *     válida, o visitante é redirecionado para /admin/login antes mesmo da
 *     página ser renderizada. A checagem de "é realmente um admin" (tabela
 *     public.admins) acontece de novo em src/app/admin/layout.tsx e, mais
 *     importante, em cada policy de RLS — o middleware é só a primeira
 *     barreira de UX, nunca a única.
 */
export async function middleware(req: NextRequest) {
  const res = NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return res;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      get(name: string) {
        return req.cookies.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        res.cookies.set({ name, value, ...options });
      },
      remove(name: string, options: CookieOptions) {
        res.cookies.set({ name, value: '', ...options });
      },
    },
  });

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const isAdminRoute = req.nextUrl.pathname.startsWith('/admin');
  const isLoginRoute = req.nextUrl.pathname.startsWith('/admin/login');

  if (isAdminRoute && !isLoginRoute && !session) {
    const loginUrl = new URL('/admin/login', req.url);
    loginUrl.searchParams.set('redirectTo', req.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoginRoute && session) {
    return NextResponse.redirect(new URL('/admin', req.url));
  }

  return res;
}

export const config = {
  matcher: ['/admin/:path*'],
};
