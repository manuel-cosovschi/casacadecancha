import type { Metadata } from 'next';
import { ProductGrid } from '@/components/store/ProductGrid';
import { getActiveProducts } from '@/lib/queries';
import { filtroDe } from '@/lib/categorias';

export const metadata: Metadata = {
  title: 'Kits para niños',
  description: 'Kits infantiles de fútbol importados: camiseta y short.',
};

export const dynamic = 'force-dynamic';

export default async function NinosPage() {
  const products = (await getActiveProducts(200)).filter((p) => filtroDe(p) === 'ninos');
  return (
    <ProductGrid
      title="Niños"
      description="Kits importados: incluyen camiseta y short."
      products={products}
    />
  );
}
