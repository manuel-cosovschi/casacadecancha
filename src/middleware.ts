import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

/**
 * Refresca la sesión de Supabase y protege /admin y /vendedor.
 *
 * Es la puerta de adelante, no la cerradura: los permisos de verdad están en la
 * base (RLS y funciones), que rechaza a quien no corresponde venga de donde venga.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Si no hay Supabase configurado, dejamos pasar (el admin mostrará aviso).
  if (!supabaseUrl || !supabaseKey) return response;

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[],
      ) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isAdmin = pathname.startsWith('/admin');
  // /admin/recuperar se entra SIN sesión (viene del link del email de recuperación).
  const isLogin = pathname === '/admin/login' || pathname === '/admin/recuperar';

  const isVendedor = pathname === '/vendedor' || pathname.startsWith('/vendedor/');

  if ((isVendedor || (isAdmin && !isLogin)) && !user) {
    const url = request.nextUrl.clone();
    url.pathname = '/admin/login';
    url.searchParams.set('redirect', pathname);
    return NextResponse.redirect(url);
  }

  if (!user) return response;
  if (pathname === '/admin/recuperar') return response;

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, active')
    .eq('id', user.id)
    .maybeSingle();
  const role = profile?.active === false ? undefined : profile?.role;
  const owner = role === 'owner' || role === 'admin';
  const ir = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = '';
    return NextResponse.redirect(url);
  };

  // Una cuenta sin permiso de trabajo no entra a ningún lado.
  const staff = owner || role === 'operator' || role === 'viewer';
  if (!staff && role !== 'seller') return isLogin ? response : ir('/admin/login');

  if (role === 'seller') return isVendedor ? response : ir('/vendedor');
  if (isVendedor) return owner ? response : ir('/admin');
  if (isLogin) return ir('/admin');

  // El operador solo accede a su propio workspace.
  const operatorAllowed =
    pathname === '/admin' ||
    pathname.startsWith('/admin/encargos') ||
    pathname.startsWith('/admin/rentabilidad') ||
    pathname.startsWith('/admin/cuenta');
  if (!owner && !operatorAllowed) return ir('/admin/encargos');

  return response;
}

export const config = {
  matcher: ['/admin/:path*', '/vendedor/:path*'],
};
