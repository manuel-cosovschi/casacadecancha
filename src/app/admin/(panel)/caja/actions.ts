'use server';

import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { enviarAvisos } from '@/lib/push';

type Result = { ok?: boolean; error?: string };

const MENSAJES: Record<string, string> = {
  NO_AUTORIZADO: 'Solo el dueño puede hacer esto.',
  CAJA_CERRADA: 'Esa caja está cerrada. Lo cerrado no se modifica: cargalo en la próxima jornada.',
  FALTA_MOTIVO: 'Escribí el motivo.',
  IMPORTE_INVALIDO: 'Revisá el importe.',
  NO_EXISTE: 'No encontramos esa operación. Actualizá la página.',
  VENTA_ANULADA: 'Esa venta ya está anulada.',
  NADA_PARA_LIQUIDAR: 'No hay nada pendiente de pago.',
};

/** Los permisos y las cuentas los resuelve cada función de la base. */
async function llamar(fn: string, args: Record<string, unknown>): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.message.startsWith('SIN_STOCK')) {
      return { error: `Ya no hay stock de ${error.message.split(':')[1] ?? 'esa prenda'}: se vendió mientras tanto.` };
    }
    if (!MENSAJES[error.message]) console.error(fn, error.message);
    return { error: MENSAJES[error.message] ?? 'No se pudo hacer. Probá de nuevo.' };
  }
  after(enviarAvisos);
  revalidatePath('/admin', 'layout');
  return { ok: true };
}

export const confirmarTransferencia = async (order: string) =>
  llamar('admin_confirmar_transferencia', { p_order: order, p_ref: null });

export const anularVenta = async (order: string, motivo: string) =>
  llamar('admin_anular_venta', { p_order: order, p_motivo: motivo });

export const resolverSolicitud = async (id: string, aprobar: boolean) =>
  llamar('admin_resolver_solicitud', { p_id: id, p_aprobar: aprobar, p_respuesta: null });

export const liquidar = async (seller: string, medio: string) =>
  llamar('admin_liquidar', { p_seller: seller, p_medio: medio, p_nota: null });

export const contarCaja = async (jornada: string, contado: number) =>
  llamar('admin_contar_caja', { p_jornada: jornada, p_contado: contado });

export async function moverCaja(_: Result, f: FormData): Promise<Result> {
  return llamar('admin_movimiento_caja', {
    p_jornada: f.get('jornada'),
    p_tipo: f.get('tipo'),
    p_monto: Number(f.get('monto')),
    p_motivo: f.get('motivo'),
  });
}
