import 'server-only';
import { createClient } from '@supabase/supabase-js';

let client: ReturnType<typeof crear> | null = null;

function crear() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}

/**
 * Cliente para lo que ve cualquiera: catálogo, precios y promo.
 *
 * A propósito sin cookies. Con la sesión puesta, la tienda leería como
 * `authenticated`, que sí tiene permiso de tabla sobre los costos; así siempre
 * entra como `anon`, que solo ve las columnas públicas.
 */
export function createPublicClient() {
  client ??= crear();
  return client;
}
