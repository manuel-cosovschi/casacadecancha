import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EmptyState, PageHeader, StatCard } from '@/components/admin/ui';
import { createClient } from '@/lib/supabase/server';
import { isOwnerRole, requireAdmin } from '@/lib/admin/auth';
import { formatPrice } from '@/lib/utils';
import { Anular, Contar, Liquidar, Movimiento, Solicitud, Transferencia } from './Controles';

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const n = (v: unknown) => Number(v) || 0;
const TIPO: Record<string, string> = {
  apertura: 'Efectivo inicial',
  venta: 'Venta',
  retiro: 'Retiro',
  ingreso: 'Ingreso',
  gasto: 'Gasto',
  correccion: 'Corrección',
  anulacion: 'Anulación',
};

export default async function CajaPage() {
  const me = await requireAdmin();
  if (!isOwnerRole(me.role)) redirect('/admin');
  const db = await createClient();
  const [jor, ven, sol, com, liq, rec, perf, mov] = await Promise.all([
    db.from('caja_jornadas').select('*').order('opened_at', { ascending: false }).limit(60),
    db.from('orders').select('*, order_items(*)').not('jornada_id', 'is', null).order('created_at', { ascending: false }).limit(400),
    db.from('caja_solicitudes').select('*').eq('status', 'pendiente').order('created_at'),
    db.from('comisiones').select('*').limit(2000),
    db.from('liquidaciones').select('*').order('paid_at', { ascending: false }).limit(30),
    db.from('stock_recuentos').select('*, product_variants(size, products(name))').order('created_at', { ascending: false }).limit(300),
    db.from('profiles').select('id, name, username, email'),
    db.from('caja_movimientos').select('*').order('created_at', { ascending: false }).limit(500),
  ]);
  const fallo = [jor, ven, sol, com, liq, rec, perf, mov].find((r) => r.error);
  if (fallo) {
    console.error('caja', fallo.error?.message);
    return (
      <div>
        <PageHeader title="Caja presencial" />
        <p className="card p-5 font-semibold text-red-700">No pudimos leer la caja. Actualizá la página en un momento.</p>
      </div>
    );
  }

  const jornadas = (jor.data ?? []) as any[];
  const ventas = (ven.data ?? []) as any[];
  const comisiones = (com.data ?? []) as any[];
  const movimientos = (mov.data ?? []) as any[];
  const nombre = (id: string) => {
    const p = (perf.data ?? []).find((x: any) => x.id === id) as any;
    return p?.name || p?.username || p?.email || 'Vendedora';
  };
  const porConfirmar = ventas.filter(
    (o) => o.payment_method === 'transfer' && !o.voided_at && ['pending_payment', 'payment_review'].includes(o.payment_status),
  );
  const abiertas = jornadas.filter((j) => j.status === 'abierta');
  const difStock = ((rec.data ?? []) as any[]).filter((r) => r.counted !== r.expected);

  // De la jornada sale cuánto le quedó a Casaca: nunca se imputa la parte de Agave.
  const cuenta = (j: any) => {
    const pagas = ventas.filter((o) => o.jornada_id === j.id && o.payment_status === 'paid');
    const c = comisiones.filter((x) => x.jornada_id === j.id).reduce((a, x) => a + n(x.amount), 0);
    const gastos = movimientos
      .filter((m) => m.jornada_id === j.id && m.kind === 'gasto')
      .reduce((a, m) => a - n(m.amount), 0);
    const vendido = pagas.reduce((a, o) => a + n(o.total), 0);
    const costo = pagas.reduce((a, o) => a + n(o.estimated_cost), 0);
    return {
      vendido,
      unidades: pagas.reduce((a, o) => a + o.order_items.reduce((b: number, i: any) => b + i.quantity, 0), 0),
      comisiones: c,
      laboral: n(j.salary_casaca) + c,
      neta: vendido - costo - n(j.salary_casaca) - c - gastos,
      esperado: movimientos.filter((m) => m.jornada_id === j.id).reduce((a, m) => a + n(m.amount), 0),
    };
  };

  const vendedoras = [...new Set(jornadas.map((j) => j.seller_id as string))].map((id) => {
    const js = jornadas.filter((j) => j.seller_id === id);
    const abiertasIds = js.filter((j) => j.status === 'abierta').map((j) => j.id);
    const debeJ = js.filter((j) => j.status === 'cerrada' && !j.liquidacion_id);
    const debeC = comisiones.filter((c) => c.seller_id === id && !c.liquidacion_id && !abiertasIds.includes(c.jornada_id));
    const cuentas = js.map(cuenta);
    const casaca = debeJ.reduce((a, j) => a + n(j.salary_casaca), 0);
    const agave = debeJ.reduce((a, j) => a + n(j.salary_agave), 0);
    const comi = debeC.reduce((a, c) => a + n(c.amount), 0);
    return {
      id,
      jornadas: js.length,
      vendido: cuentas.reduce((a, c) => a + c.vendido, 0),
      unidades: cuentas.reduce((a, c) => a + c.unidades, 0),
      dif: js.reduce((a, j) => a + n(j.cash_difference), 0),
      debeJ: debeJ.length,
      casaca,
      agave,
      comi,
      total: casaca + agave + comi,
      pagado: ((liq.data ?? []) as any[])
        .filter((l) => l.seller_id === id)
        .reduce((a, l) => a + n(l.salary_casaca) + n(l.salary_agave) + n(l.commissions), 0),
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caja presencial"
        description="Lo que pasa en la app de la vendedora."
        action={<Link href="/vendedor" className="btn-outline !py-2">Abrir la app de ventas</Link>}
      />

      {porConfirmar.length > 0 && (
        <section className="card border-2 border-amber-400 p-5">
          <h2 className="mb-1 text-lg font-bold">Transferencias por confirmar</h2>
          <p className="mb-4 text-sm text-navy/70">
            Mirá el movimiento en tu cuenta, no la captura del cliente. Al confirmar, la vendedora ve que ya puede entregar.
          </p>
          <ul className="divide-y divide-navy/10">
            {porConfirmar.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-xl font-bold">{formatPrice(o.total)}</p>
                  <p className="text-sm">{o.order_items.map((i: any) => `${i.quantity} x ${i.product_name}${i.size ? ` (${i.size})` : ''}`).join(', ')}</p>
                  <p className="text-xs text-navy/60">
                    {fecha(o.created_at)} · {nombre(o.seller_id)} · {o.order_number} ·{' '}
                    {o.stock_state === 'reserved' ? `reservado hasta ${fecha(o.reserved_until)}` : 'la reserva venció'}
                  </p>
                </div>
                <Transferencia id={o.id} total={formatPrice(o.total)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {(sol.data ?? []).length > 0 && (
        <section className="card border-2 border-amber-400 p-5">
          <h2 className="mb-4 text-lg font-bold">Pedidos de la vendedora</h2>
          <ul className="divide-y divide-navy/10">
            {((sol.data ?? []) as any[]).map((s) => {
              const v = ventas.find((o) => o.id === s.order_id);
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-bold">
                      {{ anulacion: 'Anular una venta', retiro: 'Sacar plata de la caja', gasto: 'Pagar un gasto', correccion: 'Corregir un error' }[s.kind as string]}
                      {s.amount != null && `: ${formatPrice(s.amount)}`}
                      {v && `: ${v.order_number}, ${formatPrice(v.total)}`}
                    </p>
                    <p className="text-sm">{s.detail}</p>
                    <p className="text-xs text-navy/60">{fecha(s.created_at)} · {nombre(s.seller_id)}</p>
                  </div>
                  <Solicitud id={s.id} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {abiertas.length === 0 && <EmptyState message="No hay ninguna caja abierta en este momento." />}
      {abiertas.map((j) => {
        const c = cuenta(j);
        return (
          <section key={j.id} className="card space-y-4 p-5">
            <h2 className="text-lg font-bold">
              Caja abierta de {nombre(j.seller_id)} <span className="text-sm font-normal text-navy/60">desde {fecha(j.opened_at)}</span>
            </h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label="Vendido y cobrado" value={formatPrice(c.vendido)} accent="green" />
              <StatCard label="Unidades" value={String(c.unidades)} />
              <StatCard label="Efectivo en caja" value={formatPrice(c.esperado)} hint={`Empezó con ${formatPrice(j.opening_cash)}`} />
              <StatCard label="Costo laboral Casaca" value={formatPrice(c.laboral)} hint={`${formatPrice(c.comisiones)} de comisiones`} />
              <StatCard label="Ganancia neta" value={formatPrice(c.neta)} accent={c.neta >= 0 ? 'green' : 'red'} />
            </div>
            <Movimiento jornada={j.id} />
          </section>
        );
      })}

      {vendedoras.map((v) => (
        <section key={v.id} className="card space-y-4 p-5">
          <h2 className="text-lg font-bold">{nombre(v.id)}</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <StatCard label="Jornadas" value={String(v.jornadas)} />
            <StatCard label="Vendido" value={formatPrice(v.vendido)} hint={`${v.unidades} unidades`} />
            <StatCard label="Promedio por jornada" value={formatPrice(v.jornadas ? v.vendido / v.jornadas : 0)} />
            <StatCard label="Diferencias de caja" value={formatPrice(v.dif)} accent={v.dif < 0 ? 'red' : 'navy'} />
            <StatCard label="Ya le pagaste" value={formatPrice(v.pagado)} />
            <StatCard label="Le debés" value={formatPrice(v.total)} accent={v.total > 0 ? 'amber' : 'navy'} />
          </div>
          {v.total > 0 && (
            <>
              <p className="text-sm">
                {v.debeJ} {v.debeJ === 1 ? 'jornada cerrada' : 'jornadas cerradas'}: {formatPrice(v.casaca)} de sueldo Casaca,{' '}
                {formatPrice(v.agave)} de sueldo Agave Trip y {formatPrice(v.comi)} de comisiones. A Casaca le corresponden{' '}
                <strong>{formatPrice(v.casaca + v.comi)}</strong>.
              </p>
              <Liquidar seller={v.id} total={formatPrice(v.total)} />
            </>
          )}
        </section>
      ))}

      {difStock.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-bold">Diferencias al contar el stock</h2>
          <ul className="space-y-1 text-sm">
            {difStock.slice(0, 20).map((r) => (
              <li key={r.id}>
                {fecha(r.created_at)}: {r.product_variants?.products?.name} {r.product_variants?.size}. El sistema decía{' '}
                <strong>{r.expected}</strong> y contó <strong>{r.counted}</strong>.
              </li>
            ))}
          </ul>
          <Link href="/admin/stock" className="mt-3 inline-block text-sm font-semibold underline">Ajustar el stock</Link>
        </section>
      )}

      {jornadas.length > 0 && (
        <section className="card overflow-x-auto p-5">
          <h2 className="mb-3 text-lg font-bold">Jornadas</h2>
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="text-left text-navy/60">
                {['Abrió', 'Cerró', 'Vendedora', 'Vendido', 'Unid.', 'Esperado', 'Contado', 'Diferencia', 'Costo laboral', 'Ganancia neta', 'Pago'].map((t) => (
                  <th key={t} className="py-2 pr-3">{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {jornadas.map((j) => {
                const c = cuenta(j);
                return (
                  <tr key={j.id} className="border-t border-navy/10 tabular-nums">
                    <td className="py-2 pr-3">{fecha(j.opened_at)}</td>
                    <td className="pr-3">{j.closed_at ? fecha(j.closed_at) : 'Abierta'}{j.summary?.cierre_automatico && ' (sola)'}</td>
                    <td className="pr-3">{nombre(j.seller_id)}</td>
                    <td className="pr-3">{formatPrice(c.vendido)}</td>
                    <td className="pr-3">{c.unidades}</td>
                    <td className="pr-3">{formatPrice(j.expected_cash ?? c.esperado)}</td>
                    <td className="pr-3">{j.counted_cash != null ? formatPrice(j.counted_cash) : j.status === 'cerrada' ? <Contar id={j.id} /> : '—'}</td>
                    <td className={`pr-3 ${n(j.cash_difference) ? 'font-bold text-red-700' : ''}`}>{j.cash_difference != null ? formatPrice(j.cash_difference) : '—'}</td>
                    <td className="pr-3">{formatPrice(c.laboral)}</td>
                    <td className="pr-3">{formatPrice(c.neta)}</td>
                    <td>{j.status === 'abierta' ? '—' : j.liquidacion_id ? 'Pagada' : 'Pendiente'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {ventas.length > 0 && (
        <section className="card overflow-x-auto p-5">
          <h2 className="mb-3 text-lg font-bold">Últimas ventas</h2>
          <table className="w-full min-w-[760px] text-sm">
            <tbody>
              {ventas.slice(0, 60).map((o) => (
                <tr key={o.id} className="border-t border-navy/10">
                  <td className="py-2 pr-3">{fecha(o.created_at)}</td>
                  <td className="pr-3">
                    <Link href={`/admin/pedidos/${o.order_number}`} className="font-semibold underline">{o.order_number}</Link>
                  </td>
                  <td className="pr-3">{o.order_items.map((i: any) => `${i.quantity} x ${i.product_name}${i.size ? ` (${i.size})` : ''}`).join(', ')}</td>
                  <td className="pr-3 tabular-nums">{formatPrice(o.total)}</td>
                  <td className="pr-3">{o.payment_method === 'cash' ? 'Efectivo' : 'Transferencia'}</td>
                  <td className="pr-3">
                    {o.voided_at ? `Anulada: ${o.void_reason}` : o.payment_status === 'paid' ? 'Cobrada' : 'Por confirmar'}
                  </td>
                  <td>{!o.voided_at && <Anular id={o.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {movimientos.some((m) => !['venta', 'apertura'].includes(m.kind)) && (
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-bold">Retiros, gastos y correcciones</h2>
          <ul className="space-y-1 text-sm">
            {movimientos
              .filter((m) => !['venta', 'apertura'].includes(m.kind))
              .slice(0, 40)
              .map((m) => (
                <li key={m.id} className="flex justify-between gap-3 border-t border-navy/10 py-2">
                  <span>{fecha(m.created_at)} · {TIPO[m.kind]}: {m.reason}</span>
                  <span className="font-bold tabular-nums">{formatPrice(m.amount)}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
