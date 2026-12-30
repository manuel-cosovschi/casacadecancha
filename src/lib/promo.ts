/**
 * La única promo de la tienda: llevando N o más prendas que participan, se
 * descuenta un monto fijo en cada una.
 *
 * Esto es para MOSTRAR. Lo que se cobra lo calcula `_cotizar()` en la base
 * (migración 0057), con la configuración de `commercial_config`; si los dos
 * números no coinciden, la base rechaza el pedido y se pide actualizar. Las dos
 * cuentas se prueban con los mismos casos en `scripts/check-promo.ts`.
 */
export interface PromoVigente {
  active: boolean;
  amount: number;
  min_qty: number;
  ends_at?: string | null;
}

export const SIN_PROMO: PromoVigente = { active: false, amount: 0, min_qty: 2 };

export interface LineaPromo {
  price: number;
  quantity: number;
  promo?: boolean;
}

export interface Cuenta {
  subtotal: number;
  descuento: number;
  total: number;
  unidades: number;
  /** Prendas del carrito que participan de la promo. */
  elegibles: number;
  aplica: boolean;
  /** Cuántas prendas faltan para que se active. 0 si ya está o si no hay promo. */
  faltan: number;
}

/** Descuento de una línea, dado si la promo está aplicando al carrito. */
export function descuentoLinea(l: LineaPromo, aplica: boolean, promo: PromoVigente): number {
  return aplica && l.promo ? Math.min(promo.amount, l.price) * l.quantity : 0;
}

export function cuentaCarrito(lineas: LineaPromo[], promo: PromoVigente): Cuenta {
  const subtotal = lineas.reduce((a, l) => a + l.price * l.quantity, 0);
  const unidades = lineas.reduce((a, l) => a + l.quantity, 0);
  const elegibles = lineas.reduce((a, l) => a + (l.promo ? l.quantity : 0), 0);
  const corre = promo.active && promo.amount > 0;
  const aplica = corre && elegibles >= promo.min_qty;
  const descuento = lineas.reduce((a, l) => a + descuentoLinea(l, aplica, promo), 0);
  return {
    subtotal,
    descuento,
    total: subtotal - descuento,
    unidades,
    elegibles,
    aplica,
    faltan: corre && elegibles > 0 && !aplica ? promo.min_qty - elegibles : 0,
  };
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`;

/** El cartel de la promo, en dos renglones. */
export function textoPromo(promo: PromoVigente): { arriba: string; abajo: string } {
  return {
    arriba: `Llevando ${promo.min_qty} o más prendas`,
    abajo: `${pesos(promo.amount)} OFF en cada una`,
  };
}

/** Lo que se le dice a quien tiene el carrito abierto, o null si no hay nada que decir. */
export function mensajePromo(c: Cuenta, promo: PromoVigente): string | null {
  if (c.aplica) return `¡Promoción aplicada! Ahorrás ${pesos(c.descuento)}.`;
  if (c.faltan > 0) {
    const n = c.faltan === 1 ? 'una prenda más' : `${c.faltan} prendas más`;
    return `Agregá ${n} y obtené ${pesos(promo.amount)} de descuento en cada una.`;
  }
  return null;
}
