import { after, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { enviarAvisos } from '@/lib/push';

/**
 * Puerta de la app de la vendedora hacia la base.
 *
 * No decide nada: cada función `vendedor_*` verifica quién es, qué puede hacer,
 * el precio y el stock. Acá solo se limita a cuáles se puede llamar y se manda
 * al dueño lo que corresponda avisar.
 */
const LEE = ['estado', 'catalogo', 'venta', 'ventas', 'ganancias'];
const ESCRIBE = ['abrir', 'vender', 'solicitar', 'error', 'cerrar'];

export async function POST(request: Request) {
  // Un formulario de otro sitio no puede mandar JSON sin pasar por CORS.
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ error: 'PEDIDO_INVALIDO' }, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  const fn = String(body?.fn ?? '');
  if (!LEE.includes(fn) && !ESCRIBE.includes(fn)) {
    return NextResponse.json({ error: 'PEDIDO_INVALIDO' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'SIN_SESION' }, { status: 401 });

  const { data, error } = await supabase.rpc(`vendedor_${fn}`, body.args ?? {});
  if (error) {
    // Los códigos propios vienen en mayúsculas; cualquier otra cosa no se muestra.
    const codigo = /^[A-Z_]+(:.*)?$/.test(error.message) ? error.message : 'ERROR';
    if (codigo === 'ERROR') console.error('vendedor', fn, error.message);
    return NextResponse.json({ error: codigo }, { status: codigo === 'ERROR' ? 500 : 409 });
  }
  // El catálogo libera reservas vencidas, y eso también puede dejar un aviso.
  if (ESCRIBE.includes(fn) || fn === 'catalogo') after(enviarAvisos);
  return NextResponse.json({ data });
}
