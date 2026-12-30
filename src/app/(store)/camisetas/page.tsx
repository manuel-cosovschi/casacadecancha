import type { Metadata } from 'next';
import { Catalogo } from '@/components/store/Catalogo';
import { SmartSearch } from '@/components/store/SmartSearch';
import { getActiveProducts } from '@/lib/queries';

export const metadata: Metadata = {
  title: 'Camisetas de fútbol',
  description:
    'Camisetas importadas, ICON, retro, kits para chicos y más. Envíos a todo el país desde Mar del Plata.',
};

export const dynamic = 'force-dynamic';

export default async function CamisetasPage() {
  // Entra también lo agotado: se ve al final, con su cartel y sin poder comprarse.
  const products = await getActiveProducts(200);
  return (
    <div className="container-page py-8">
      <SmartSearch />
      <h1 className="mb-1 text-3xl font-extrabold uppercase text-navy">Catálogo</h1>
      <p className="mb-6 text-navy/70">Elegí por tipo o por talle. Lo que ves tiene el stock al día.</p>
      <Catalogo products={products} />
    </div>
  );
}
