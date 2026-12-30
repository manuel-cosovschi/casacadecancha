'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

type Result = { ok?: boolean; error?: string };

async function guardar(fn: string, args: Record<string, unknown>): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.message === 'NO_AUTORIZADO') return { error: 'Solo el dueño puede cambiar esto.' };
    console.error(fn, error.message);
    return { error: 'No se guardó. Revisá los números y probá de nuevo.' };
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

const num = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? '').trim();
  return v === '' ? NaN : Number(v);
};
// Los días se eligen en hora argentina: empiezan a las 0 y terminan 23:59.
const dia = (f: FormData, k: string, hora: string) => {
  const v = String(f.get(k) ?? '');
  return v ? `${v}T${hora}-03:00` : '';
};

export async function guardarCategoria(_: Result, f: FormData): Promise<Result> {
  const price = num(f, 'price');
  if (!(price > 0)) return { error: 'El precio tiene que ser mayor a cero.' };
  const comision = String(f.get('comision'));
  return guardar('admin_guardar_categoria', {
    p_key: f.get('key'),
    p: {
      label: f.get('label'),
      price,
      promo_eligible: f.get('promo') === 'on',
      commission_eligible: comision === 'si',
      commission_confirmed: comision !== 'pendiente',
    },
  });
}

export async function guardarPromo(_: Result, f: FormData): Promise<Result> {
  const p = {
    promo_active: f.get('promo_active') === 'on',
    promo_amount: num(f, 'promo_amount'),
    promo_min_qty: num(f, 'promo_min_qty'),
    promo_starts_at: dia(f, 'desde', '00:00:00'),
    promo_ends_at: dia(f, 'hasta', '23:59:59'),
  };
  if (!(p.promo_amount >= 0) || !(p.promo_min_qty >= 1)) return { error: 'Revisá el descuento y la cantidad.' };
  return guardar('admin_guardar_comercial', { p });
}

export async function guardarReglas(_: Result, f: FormData): Promise<Result> {
  const p = Object.fromEntries(
    ['salary_casaca', 'salary_agave', 'commission_amount', 'transfer_hold_hours', 'mp_surcharge_pct'].map((k) => [k, num(f, k)]),
  );
  if (Object.values(p).some((v) => !(v >= 0))) return { error: 'Completá todos los números.' };
  return guardar('admin_guardar_comercial', { p });
}
