'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertWriter, logActivity } from '@/lib/admin/actions-helpers';
import { sendOrderConfirmation } from '@/lib/notify-order';
import type { OrderStatus, PaymentStatus } from '@/lib/types';

type Result = { ok?: boolean; error?: string };

/** Lo que rechaza la base, dicho para una persona. */
function mensaje(raw: string): string {
  if (raw.includes('SIN_STOCK')) return 'No hay stock para confirmar este pedido.';
  if (raw.includes('VENTA_COBRADA')) return 'Es una venta de la caja ya cobrada: para deshacerla hay que anularla.';
  if (raw.includes('VENTA_ANULADA')) return 'Esta venta está anulada.';
  if (raw.includes('NO_AUTORIZADO')) return 'No tenés permiso para hacer esto.';
  return raw;
}

export async function setPaymentStatus(
  orderId: string,
  orderNumber: string,
  status: PaymentStatus,
  reference?: string,
): Promise<Result> {
  try {
    await assertWriter();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const supabase = await createClient();

  const { data: prev } = await supabase
    .from('orders')
    .select('payment_status')
    .eq('id', orderId)
    .maybeSingle();

  // El estado, el stock, la caja y la comisión se mueven juntos en la base.
  const { error } = await supabase.rpc('admin_estado_pago', {
    p_order: orderId,
    p_status: status,
    p_ref: reference || null,
  });
  if (error) return { error: mensaje(error.message) };

  if (status === 'paid' && prev?.payment_status !== 'paid') await sendOrderConfirmation(orderNumber);

  await logActivity('payment_status', 'order', orderId, { status });
  revalidatePath(`/admin/pedidos/${orderNumber}`);
  revalidatePath('/admin/pedidos');
  return { ok: true };
}

export async function setOrderStatus(
  orderId: string,
  orderNumber: string,
  status: OrderStatus,
): Promise<Result> {
  try {
    await assertWriter();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_estado_pedido', { p_order: orderId, p_status: status });
  if (error) return { error: mensaje(error.message) };

  await logActivity('order_status', 'order', orderId, { status });
  revalidatePath(`/admin/pedidos/${orderNumber}`);
  revalidatePath('/admin/pedidos');
  return { ok: true };
}

export async function updateOrderFields(
  formData: FormData,
): Promise<Result> {
  try {
    await assertWriter();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const supabase = await createClient();
  const orderId = formData.get('order_id')?.toString();
  const orderNumber = formData.get('order_number')?.toString() || '';
  if (!orderId) return { error: 'Pedido inválido.' };

  const payload: Record<string, unknown> = {
    tracking_code: formData.get('tracking_code')?.toString() || null,
    carrier: formData.get('carrier')?.toString() || null,
    shipping_cost: Number(formData.get('shipping_cost') || 0),
    internal_notes: formData.get('internal_notes')?.toString() || null,
  };
  const { error } = await supabase.from('orders').update(payload).eq('id', orderId);
  if (error) return { error: error.message };
  await logActivity('update', 'order', orderId, {});
  revalidatePath(`/admin/pedidos/${orderNumber}`);
  return { ok: true };
}
