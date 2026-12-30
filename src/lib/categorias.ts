import type { FiltroComercial, Product } from '@/lib/types';

/**
 * Lo que se ve de cada categoría comercial. El precio NO está acá: vive en
 * `commercial_categories` y se cambia desde Admin → Precios y promo.
 */
const CATEGORIAS: Record<string, { filtro: FiltroComercial; calidad: string }> = {
  argentina_2006: { filtro: 'jugador', calidad: 'Nacional' },
  kit_infantil: { filtro: 'ninos', calidad: 'Importado' },
  icon: { filtro: 'icon', calidad: 'Importada · ICON' },
  jugador: { filtro: 'jugador', calidad: 'Importada · Calidad jugador' },
  jugador_boca_river: { filtro: 'jugador', calidad: 'Importada · Calidad jugador' },
  pantalon_2006: { filtro: 'pantalones', calidad: 'Importado' },
  pelota_mundial: { filtro: 'pelotas', calidad: 'Réplica' },
};

export const FILTROS: { key: FiltroComercial; label: string }[] = [
  { key: 'jugador', label: 'Jugador' },
  { key: 'icon', label: 'ICON' },
  { key: 'ninos', label: 'Niños' },
  { key: 'pantalones', label: 'Pantalones' },
  { key: 'pelotas', label: 'Pelotas' },
];

type ConCategoria = Pick<Product, 'commercial_category'>;

export function calidadDe(p: ConCategoria): string | null {
  return CATEGORIAS[p.commercial_category ?? '']?.calidad ?? null;
}

export function filtroDe(p: ConCategoria): FiltroComercial | null {
  return CATEGORIAS[p.commercial_category ?? '']?.filtro ?? null;
}
