'use client';

import { useMemo, useState } from 'react';
import { ProductCard } from '@/components/store/ProductCard';
import { FILTROS, filtroDe } from '@/lib/categorias';
import { compararTalles } from '@/lib/talles';
import { availableStock, cn, estaAgotado } from '@/lib/utils';
import type { FiltroComercial, Product } from '@/lib/types';

type Orden = 'destacados' | 'menor' | 'mayor' | 'nombre';

/** La grilla del catálogo con filtro por tipo, por talle con stock y orden. */
export function Catalogo({ products }: { products: Product[] }) {
  const [filtro, setFiltro] = useState<FiltroComercial | null>(null);
  const [talle, setTalle] = useState('');
  const [orden, setOrden] = useState<Orden>('destacados');

  const filtros = FILTROS.filter((f) => products.some((p) => filtroDe(p) === f.key));
  const talles = useMemo(() => {
    const s = new Set<string>();
    for (const p of products)
      for (const v of p.variants ?? []) if (v.active && v.size && availableStock(v) > 0) s.add(v.size);
    return [...s].sort(compararTalles);
  }, [products]);

  const visibles = useMemo(() => {
    const lista = products.filter(
      (p) =>
        (!filtro || filtroDe(p) === filtro) &&
        (!talle || (p.variants ?? []).some((v) => v.active && v.size === talle && availableStock(v) > 0)),
    );
    if (orden === 'menor') lista.sort((a, b) => a.price - b.price);
    if (orden === 'mayor') lista.sort((a, b) => b.price - a.price);
    if (orden === 'nombre') lista.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    // Lo que se puede comprar va primero, sea cual sea el orden elegido.
    return lista.sort((a, b) => Number(estaAgotado(a)) - Number(estaAgotado(b)));
  }, [products, filtro, talle, orden]);

  const chip = (activo: boolean) =>
    cn(
      'min-h-11 shrink-0 rounded-full border-2 px-4 text-sm font-bold transition',
      activo ? 'border-navy bg-navy text-cream' : 'border-navy/15 bg-white text-navy hover:border-navy',
    );

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
        <button type="button" aria-pressed={!filtro} className={chip(!filtro)} onClick={() => setFiltro(null)}>
          Todo
        </button>
        {filtros.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filtro === f.key}
            className={chip(filtro === f.key)}
            onClick={() => setFiltro(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="mb-6 grid grid-cols-2 gap-2 sm:max-w-md">
        <select value={talle} onChange={(e) => setTalle(e.target.value)} className="input" aria-label="Talle">
          <option value="">Todos los talles</option>
          {talles.map((t) => (
            <option key={t} value={t}>
              Talle {t}
            </option>
          ))}
        </select>
        <select
          value={orden}
          onChange={(e) => setOrden(e.target.value as Orden)}
          className="input"
          aria-label="Ordenar"
        >
          <option value="destacados">Destacados</option>
          <option value="menor">Menor precio</option>
          <option value="mayor">Mayor precio</option>
          <option value="nombre">Nombre</option>
        </select>
      </div>

      {visibles.length === 0 ? (
        <div className="card p-10 text-center text-navy/60">
          No hay productos con ese filtro.{' '}
          <button
            type="button"
            className="font-bold text-navy underline"
            onClick={() => {
              setFiltro(null);
              setTalle('');
            }}
          >
            Ver todo
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {visibles.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
