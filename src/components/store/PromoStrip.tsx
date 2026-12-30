import Link from 'next/link';
import { textoPromo, type PromoVigente } from '@/lib/promo';

/** El cartel de la promo. Sale de la configuración: si se apaga, desaparece. */
export function PromoStrip({ promo }: { promo: PromoVigente }) {
  const t = textoPromo(promo);
  return (
    <Link href="/camisetas" className="block bg-gold text-navy transition hover:brightness-105">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-center gap-x-3 px-4 py-2.5 text-center font-display uppercase leading-tight sm:flex-row">
        <span className="text-sm font-bold tracking-wide sm:text-lg">{t.arriba}</span>
        <span className="text-xl font-black tracking-tight sm:text-2xl">{t.abajo}</span>
      </div>
    </Link>
  );
}
