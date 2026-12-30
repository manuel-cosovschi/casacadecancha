import 'server-only';
import { cache } from 'react';
import { createPublicClient } from '@/lib/supabase/public';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { SIN_PROMO, type PromoVigente } from '@/lib/promo';
import type { FiltroComercial } from '@/lib/types';

export interface CategoriaComercial {
  key: string;
  label: string;
  price: number;
  promo: boolean;
  filtro: FiltroComercial;
  calidad: string;
}

export interface Comercial {
  promo: PromoVigente;
  mp_surcharge_pct: number;
  categories: CategoriaComercial[];
}

/**
 * Precios por categoría y promo vigente, leídos de la base en cada visita.
 *
 * Si la base no contesta, no hay promo: es preferible no anunciarla a prometer
 * un descuento que después no se cobra.
 */
export const getComercial = cache(async (): Promise<Comercial> => {
  const vacio: Comercial = { promo: SIN_PROMO, mp_surcharge_pct: 0, categories: [] };
  if (!isSupabaseConfigured()) return vacio;
  try {
    const { data } = await createPublicClient().rpc('comercial_publico');
    return data ? { ...vacio, ...(data as Comercial), categories: (data as Comercial).categories ?? [] } : vacio;
  } catch {
    return vacio;
  }
});
