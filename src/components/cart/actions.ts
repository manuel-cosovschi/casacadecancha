'use server';

import { createPublicClient } from '@/lib/supabase/public';
import { availableStock } from '@/lib/utils';

export interface EstadoLinea {
  variantId: string;
  name: string;
  price: number;
  promo: boolean;
  maxStock: number;
}

/**
 * Precio, promo y stock de hoy de lo que hay en el carrito.
 *
 * El carrito vive en el teléfono del cliente y puede tener semanas. Lo que no
 * vuelve en la respuesta ya no se vende. `null` = no se pudo preguntar, y ahí
 * no se toca nada.
 */
export async function estadoCarrito(variantIds: string[]): Promise<EstadoLinea[] | null> {
  const ids = (Array.isArray(variantIds) ? variantIds : [])
    .filter((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 50);
  if (ids.length === 0) return [];
  try {
    const { data, error } = await createPublicClient()
      .from('product_variants')
      .select(
        'id, stock_physical, stock_reserved, encargo_reserved, active, products!inner(name, price, active, promo_eligible, allow_backorder, commercial_category)',
      )
      .in('id', ids)
      .eq('active', true);
    if (error || !data) return null;
    return (data as any[])
      .filter((v) => v.products?.active && v.products.commercial_category)
      .map((v) => ({
        variantId: v.id,
        name: v.products.name,
        price: Number(v.products.price),
        promo: Boolean(v.products.promo_eligible),
        maxStock: v.products.allow_backorder ? 99 : availableStock(v),
      }))
      .filter((l) => l.maxStock > 0);
  } catch {
    return null;
  }
}
