import Link from 'next/link';
import { PageHeader, EmptyState } from '@/components/admin/ui';
import { ExportButton } from '@/components/admin/ExportButton';
import { StockBot } from './StockBot';
import { getInventory, getIncomingStock, getMovimientosStock } from '@/lib/admin/data';
import { adjustStock } from '../_crud-actions';
import { availableStock, formatPrice } from '@/lib/utils';

export default async function StockPage() {
  const [variants, incoming, movimientos] = await Promise.all([
    getInventory(),
    getIncomingStock(),
    getMovimientosStock(),
  ]);
  const agotados = variants.filter((v: any) => v.active && v.inicial > 0 && availableStock(v) <= 0);
  const botRows = variants.map((v: any) => ({
    product: v.products?.name ?? 'Producto',
    size: v.size,
    available: availableStock(v),
  }));
  const lowStock = variants.filter((v: any) => availableStock(v) <= v.stock_minimum);
  const stockValue = variants.reduce(
    (acc: number, v: any) => acc + v.stock_physical * v.costo,
    0,
  );

  return (
    <div>
      <PageHeader
        title="Stock"
        description={`${variants.length} variantes · ${lowStock.length} con bajo stock · ${agotados.length} agotadas · Stock valorizado: ${formatPrice(stockValue)}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/resumen-stock" className="btn-primary !py-2">
              Resumen PDF
            </Link>
            <ExportButton
              rows={variants.map((v: any) => ({
                producto: v.products?.name,
                talle: v.size,
                sku: v.sku,
                fisico: v.stock_physical,
                comprometido: (v.stock_reserved || 0) + (v.encargo_reserved || 0),
                disponible: availableStock(v),
                minimo: v.stock_minimum,
              }))}
              filename="stock"
            />
          </div>
        }
      />

      <StockBot rows={botRows} incoming={incoming} />

      <p className="mb-3 mt-4 rounded-lg bg-celeste/10 p-3 text-xs text-navy/70">
        <strong>Cómo leer la tabla:</strong> <b>Inicial</b> = lo contado el 30/12/2026. <b>Actual</b> = lo que hay hoy en la
        mano; baja solo con cada venta. <b>Reservado</b> = apartado para pagos por confirmar y encargos. <b>Disponible</b> =
        lo que se puede vender ahora (Actual − Reservado).
      </p>

      {variants.length === 0 ? (
        <EmptyState message="No hay variantes cargadas. Creá productos con talles." cta={{ label: 'Ir a productos', href: '/admin/productos' }} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-navy/10 text-left text-navy/50">
                <th className="p-3">Producto</th>
                <th className="p-3">Talle</th>
                <th className="p-3">Inicial</th>
                <th className="p-3">Vendido</th>
                <th className="p-3">Actual</th>
                <th className="p-3">Reservado</th>
                <th className="p-3">Disponible</th>
                <th className="p-3">Costo</th>
                <th className="p-3">Valor</th>
                <th className="p-3">Mín.</th>
                <th className="p-3">Ajustar</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v: any) => {
                const avail = availableStock(v);
                const low = avail <= v.stock_minimum;
                return (
                  <tr key={v.id} className={`border-b border-navy/5 ${low ? 'bg-amber-50' : ''}`}>
                    <td className="p-3 font-medium">{v.products?.name}</td>
                    <td className="p-3">{v.size}</td>
                    <td className="p-3 text-navy/60">{v.inicial}</td>
                    <td className="p-3 text-navy/60">{v.vendido}</td>
                    <td className="p-3 text-navy/60">{v.stock_physical}</td>
                    <td className="p-3 text-navy/60">
                      {(v.stock_reserved || 0) + (v.encargo_reserved || 0)}
                    </td>
                    <td className="p-3">
                      <span className={`font-bold ${low ? 'text-amber-700' : 'text-navy'}`}>{avail}</span>
                      {avail <= 0 && <span className="badge ml-1 bg-red-100 text-red-700">Sin stock</span>}
                    </td>
                    <td className="p-3 text-navy/60">{v.costo ? formatPrice(v.costo) : 'Sin cargar'}</td>
                    <td className="p-3 text-navy/60">{formatPrice(v.costo * v.stock_physical)}</td>
                    <td className="p-3 text-navy/50">{v.stock_minimum}</td>
                    <td className="p-3">
                      <form action={adjustStock} className="flex items-center gap-1">
                        <input type="hidden" name="variant_id" value={v.id} />
                        <input name="stock_physical" type="number" min="0" defaultValue={v.stock_physical} className="input !py-1 w-20" />
                        <button type="submit" className="text-xs font-semibold text-navy hover:underline">OK</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {movimientos.length > 0 && (
        <section className="card mt-5 p-5">
          <h2 className="mb-3 text-lg font-bold">Últimos movimientos</h2>
          <ul className="text-sm">
            {movimientos.map((m: any) => (
              <li key={m.id} className="flex justify-between gap-3 border-t border-navy/10 py-2">
                <span>
                  {new Date(m.created_at).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })}{' '}
                  · {m.product_variants?.products?.name} {m.product_variants?.size} · {m.reason ?? m.type}
                </span>
                <span className="font-bold">{m.quantity}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
