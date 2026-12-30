'use client';

import { useCart } from '@/components/cart/CartProvider';
import { mensajePromo } from '@/lib/promo';
import { cn } from '@/lib/utils';

/** Cuánto falta para la promo, o cuánto se está ahorrando. */
export function PromoAviso({ className }: { className?: string }) {
  const { cuenta, promo } = useCart();
  const msg = mensajePromo(cuenta, promo);
  if (!msg) return null;
  return (
    <p
      role="status"
      className={cn(
        'rounded-xl p-3 text-center text-sm font-bold',
        cuenta.aplica ? 'bg-green-100 text-green-800' : 'bg-gold/25 text-navy',
        className,
      )}
    >
      {msg}
    </p>
  );
}

/** Subtotal, descuento y total del carrito. */
export function CuentaCarrito() {
  const { cuenta } = useCart();
  const p = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`;
  return (
    <dl className="space-y-1.5 text-sm">
      {cuenta.descuento > 0 && (
        <>
          <div className="flex justify-between">
            <dt className="text-navy/70">Precio sin promo</dt>
            <dd className="text-navy/50 line-through">{p(cuenta.subtotal)}</dd>
          </div>
          <div className="flex justify-between font-semibold text-green-700">
            <dt>Promo por cantidad</dt>
            <dd>-{p(cuenta.descuento)}</dd>
          </div>
        </>
      )}
      <div className="flex justify-between text-base font-bold">
        <dt>Total de productos</dt>
        <dd>{p(cuenta.total)}</dd>
      </div>
    </dl>
  );
}
