import { NextResponse } from 'next/server';
import { enviarAvisos } from '@/lib/push';

/**
 * Cron: manda los avisos que quedaron en la cola.
 *
 * Normalmente salen cuando alguien usa la caja, pero el del cierre automático de
 * las 23:30 lo genera la base sola, cuando ya no hay nadie.
 */
export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET;
  if (secreto && request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }
  await enviarAvisos();
  return NextResponse.json({ ok: true });
}
