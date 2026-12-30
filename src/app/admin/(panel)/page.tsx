import { Suspense } from 'react';
import { PageHeader, StatCard } from '@/components/admin/ui';
import { RangeSelector } from '@/components/admin/RangeSelector';
import { DashboardCharts } from '@/components/admin/DashboardCharts';
import { getDashboardMetrics, type RangeKey } from '@/lib/admin/metrics';
import { CompraSemanal } from '@/components/admin/CompraSemanal';
import { requireAdmin, isOwnerRole } from '@/lib/admin/auth';
import { getAllSettings } from '@/lib/settings';
import {
  COMPRA_SEMANAL_KEY,
  sugerenciaDeCompra,
  yaSeVioEstaSemana,
} from '@/lib/admin/compra-semanal';
import { formatPrice } from '@/lib/utils';

const VALID: RangeKey[] = [
  'today',
  'yesterday',
  'last7',
  'last30',
  'this_month',
  'last_month',
  'all',
];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const { range } = await searchParams;
  const rangeKey: RangeKey = VALID.includes(range as RangeKey) ? (range as RangeKey) : 'last30';
  const [m, me, settings] = await Promise.all([
    getDashboardMetrics(rangeKey),
    requireAdmin(),
    getAllSettings(),
  ]);
  // Una vez por semana: aparece hasta que se toca "Listo" y vuelve el lunes. Solo
  // para el dueño, igual que "Qué comprar".
  const compraSemanal =
    isOwnerRole(me.role) && !yaSeVioEstaSemana(settings[COMPRA_SEMANAL_KEY])
      ? await sugerenciaDeCompra()
      : null;

  return (
    <div>
      <PageHeader
        title="Resumen"
        description={`Período: ${m.label}`}
        action={
          <Suspense>
            <RangeSelector current={rangeKey} />
          </Suspense>
        }
      />

      {compraSemanal && <CompraSemanal items={compraSemanal} />}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <StatCard label="Facturación bruta" value={formatPrice(m.grossRevenue)} />
        <StatCard label="Ventas cobradas" value={formatPrice(m.collectedRevenue)} accent="green" />
        <StatCard label="Ventas online" value={formatPrice(m.onlineRevenue)} />
        <StatCard label="Ventas presenciales" value={formatPrice(m.storeRevenue)} />
        <StatCard label="Efectivo" value={formatPrice(m.cashRevenue)} />
        <StatCard label="Transferencias" value={formatPrice(m.transferRevenue)} />
        <StatCard label="Ventas pendientes" value={formatPrice(m.pendingRevenue)} accent="amber" />
        <StatCard label="Ganancia neta est." value={formatPrice(m.netProfit)} accent={m.netProfit >= 0 ? 'green' : 'red'} />
        <StatCard label="Descuentos dados" value={formatPrice(m.discounts)} />
        <StatCard label="Comisiones" value={formatPrice(m.commissions)} />
        <StatCard label="Sueldo parte Casaca" value={formatPrice(m.salaryCasaca)} />
        <StatCard label="Pedidos" value={String(m.orders)} hint={`${m.paidOrders} pagados`} />
        <StatCard label="Pedidos pendientes" value={String(m.pendingOrders)} accent="amber" />
        <StatCard label="Pedidos entregados" value={String(m.deliveredOrders)} />
        <StatCard label="Cancelados" value={String(m.cancelledOrders)} accent="red" />
        <StatCard label="Ticket promedio" value={formatPrice(m.averageTicket)} />
        <StatCard label="Unidades vendidas" value={String(m.unitsSold)} />
        <StatCard label="Margen bruto" value={formatPrice(m.grossMargin)} />
        <StatCard label="Costo mercadería" value={formatPrice(m.cogs)} />
        <StatCard label="Inversión Ads" value={formatPrice(m.adSpend)} />
        <StatCard label="CPA" value={formatPrice(m.cpa)} hint="Costo por adquisición" />
        <StatCard label="ROAS" value={m.roas.toFixed(2)} hint="Retorno sobre Ads" />
        <StatCard label="MER" value={m.mer.toFixed(2)} hint="Eficiencia de marketing" />
        <StatCard label="Publicados sin stock" value={String(m.lowStockCount)} accent={m.lowStockCount > 0 ? 'amber' : 'navy'} />
        <StatCard label="Otros gastos" value={formatPrice(m.expensesTotal)} />
      </div>

      <DashboardCharts metrics={m} />

      {m.byTeam.length > 0 && (
        <div className="card mt-5 p-5">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-navy/60">Equipos más vendidos</h2>
          <ol className="grid gap-x-8 text-sm sm:grid-cols-2">
            {m.byTeam.map((e) => (
              <li key={e.name} className="flex justify-between border-t border-navy/5 py-2">
                <span className="font-medium">{e.name}</span>
                <span>{e.units}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {m.topProducts.length > 0 && (
        <div className="card mt-5 p-5">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-navy/60">
            Productos más vendidos
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-navy/50">
                  <th className="py-2">Producto</th>
                  <th className="py-2 text-right">Unidades</th>
                  <th className="py-2 text-right">Facturación</th>
                  <th className="py-2 text-right">Ganancia</th>
                </tr>
              </thead>
              <tbody>
                {m.topProducts.map((p) => (
                  <tr key={p.name} className="border-t border-navy/5">
                    <td className="py-2 font-medium">{p.name}</td>
                    <td className="py-2 text-right">{p.units}</td>
                    <td className="py-2 text-right">{formatPrice(p.revenue)}</td>
                    <td className="py-2 text-right text-green-600">{formatPrice(p.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
