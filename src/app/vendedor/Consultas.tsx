'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { textoPromo } from '@/lib/promo';
import { cn } from '@/lib/utils';
import type { Caja } from './App';
import {
  Aviso,
  Boton,
  Fila,
  Foto,
  Icono,
  Importe,
  Pantalla,
  compartir,
  dia,
  guardar,
  hora,
  leer,
  mensaje,
  nombreConTalle,
  pedir,
  pesos,
  sinTalle,
  type Venta,
} from './base';
import { Buscador, Copiar, useVenta } from './Vender';

/** Pide algo y muestra lo último guardado mientras tanto o si no hay conexión. */
function useGuardado<T>(fn: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vivo = true;
    setData((d) => d ?? leer<T>(fn));
    pedir<T>(fn)
      .then((d) => {
        guardar(fn, d);
        if (!vivo) return;
        setData(d);
        setError(null);
      })
      .catch((e) => vivo && setError(mensaje(e)));
    return () => {
      vivo = false;
    };
  }, [fn, vuelta]);
  return { data, error, recargar: () => setVuelta((n) => n + 1) };
}

export function Stock({ caja }: { caja: Caja }) {
  return (
    <Pantalla titulo="Stock" volver={caja.volver}>
      <Buscador catalogo={caja.catalogo}>
        {(lista) => (
          <ul className="space-y-3">
            {lista.map((p) => (
              <li key={p.id} className="flex gap-3 rounded-2xl bg-white p-3 shadow-soft">
                <Foto src={p.foto} className="h-24 w-24 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold leading-tight">{p.nombre}</p>
                  <p className="text-lg font-semibold tabular-nums">{pesos(p.precio)}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.talles.map((t) => (
                      <span
                        key={t.id}
                        className={cn(
                          'rounded-lg px-3 py-1.5 text-lg font-bold',
                          t.quedan > 0 ? 'bg-green-100 text-green-900' : 'bg-navy/10 text-navy/60',
                        )}
                      >
                        {sinTalle(t.talle) ? '' : `${t.talle}: `}
                        {t.quedan > 0 ? t.quedan : 'sin stock'}
                      </span>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Buscador>
    </Pantalla>
  );
}

export function Precios({ caja }: { caja: Caja }) {
  const { promo, categories } = caja.estado.comercial;
  const t = textoPromo(promo);
  return (
    <Pantalla titulo="Precios y promociones" volver={caja.volver}>
      {promo.active ? (
        <div className="mb-4 rounded-3xl bg-navy p-5 text-center text-cream">
          <p className="text-xl font-bold">{t.arriba}</p>
          <p className="font-display text-4xl font-extrabold uppercase text-celeste">{t.abajo}</p>
          <p className="mt-2 text-lg">Se descuenta sola. Se pueden mezclar modelos y talles.</p>
        </div>
      ) : (
        <div className="mb-4">
          <Aviso>Hoy no hay promociones activas.</Aviso>
        </div>
      )}
      <ul className="divide-y divide-navy/10 rounded-2xl bg-white px-4 shadow-soft">
        {categories.map((c) => (
          <li key={c.key} className="flex items-center justify-between gap-3 py-4">
            <span className="min-w-0">
              <span className="block text-lg font-semibold leading-tight">{c.label}</span>
              {promo.active && (
                <span className={cn('text-base', c.promo ? 'text-green-800' : 'text-[#101820]/60')}>
                  {c.promo ? 'Entra en la promo' : 'No entra en la promo'}
                </span>
              )}
            </span>
            <span className="text-2xl font-bold tabular-nums">{pesos(c.price)}</span>
          </li>
        ))}
      </ul>
    </Pantalla>
  );
}

const estadoVenta = (v: Venta): [string, string] =>
  v.anulada
    ? ['Anulada', 'bg-red-100 text-red-900']
    : v.pago === 'paid'
      ? ['Cobrada', 'bg-green-100 text-green-900']
      : ['rejected', 'cancelled'].includes(v.pago)
        ? ['No se cobró', 'bg-red-100 text-red-900']
        : ['Por confirmar', 'bg-amber-100 text-amber-950'];

export function Ventas({ caja }: { caja: Caja }) {
  const { data, error } = useGuardado<Venta[]>('ventas');
  return (
    <Pantalla titulo="Mis ventas" volver={caja.volver}>
      {error && (
        <div className="mb-4">
          <Aviso tono="ojo">{error}</Aviso>
        </div>
      )}
      {!data && !error && <p className="text-xl font-semibold">Buscando tus ventas…</p>}
      {data?.length === 0 && <p className="py-10 text-center text-xl font-semibold">Todavía no hiciste ventas.</p>}
      <ul className="space-y-3">
        {data?.map((v) => {
          const [t, c] = estadoVenta(v);
          return (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => caja.ir({ p: 'venta', id: v.id })}
                className="w-full rounded-2xl bg-white p-4 text-left shadow-soft active:scale-[0.99]"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-2xl font-bold tabular-nums">{pesos(v.total)}</span>
                  <span className={cn('rounded-full px-3 py-1 text-base font-bold', c)}>{t}</span>
                </span>
                <span className="mt-1 block text-lg leading-snug">
                  {v.items.map((i) => `${i.cantidad} x ${nombreConTalle(i.nombre, i.talle)}`).join(', ')}
                </span>
                <span className="text-base text-[#101820]/70">
                  {dia(v.fecha)}, {hora(v.fecha)} · {v.medio === 'cash' ? 'Efectivo' : 'Transferencia'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Pantalla>
  );
}

export function DetalleVenta({ caja, id }: { caja: Caja; id: string }) {
  const { venta: v, error, setVenta } = useVenta(caja, id);
  const [pide, setPide] = useState(false);
  if (!v) {
    return (
      <Pantalla titulo="Venta" volver={caja.volver}>
        {error ? <Aviso tono="mal">{error}</Aviso> : <p className="text-xl font-semibold">Buscando la venta…</p>}
      </Pantalla>
    );
  }
  const [t, c] = estadoVenta(v);
  return (
    <Pantalla
      titulo="Venta"
      volver={caja.volver}
      pie={
        !v.anulada && (
          <Boton onClick={() => compartir(v)}>
            <Icono n="compartir" /> Compartir comprobante
          </Boton>
        )
      }
    >
      <div className="rounded-2xl bg-white p-4 shadow-soft">
        <div className="flex items-center justify-between gap-2">
          <p className="text-4xl font-bold tabular-nums">{pesos(v.total)}</p>
          <span className={cn('rounded-full px-3 py-1 text-base font-bold', c)}>{t}</span>
        </div>
        <ul className="my-3 divide-y divide-navy/10 border-y border-navy/10">
          {v.items.map((i, k) => (
            <li key={k} className="flex justify-between gap-3 py-2 text-lg">
              <span>
                {i.cantidad} x {nombreConTalle(i.nombre, i.talle)}
              </span>
              <span className="font-bold tabular-nums">{pesos(i.precio * i.cantidad)}</span>
            </li>
          ))}
        </ul>
        <Fila t="Precio original" v={pesos(v.subtotal)} />
        {v.descuento > 0 && <Fila t="Descuento" v={`-${pesos(v.descuento)}`} />}
        <Fila t="Pago" v={v.medio === 'cash' ? 'Efectivo' : 'Transferencia'} />
        {v.recibido != null && <Fila t="Recibiste" v={pesos(v.recibido)} />}
        {(v.vuelto ?? 0) > 0 && <Fila t="Vuelto" v={pesos(v.vuelto!)} />}
        <Fila t="Tu comisión" v={pesos(v.comision)} />
        <Fila t="Fecha" v={`${dia(v.fecha)}, ${hora(v.fecha)}`} />
        <Fila t="Vendedora" v={v.vendedora ?? '—'} />
        <Fila t="Número" v={v.numero} />
      </div>
      <div className="mt-4 space-y-3">
        {!v.anulada && v.pago === 'pending_payment' && (
          <Aviso tono="ojo">El pago todavía no está confirmado. No entregues la prenda.</Aviso>
        )}
        {v.anulada && <Aviso tono="mal">Anulada{v.motivo ? `: ${v.motivo}` : ''}.</Aviso>}
        {v.solicitud === 'pendiente' && <Aviso>Ya pediste anularla. Falta que Manuel lo autorice.</Aviso>}
        {v.solicitud === 'rechazada' && !v.anulada && <Aviso>Manuel no autorizó la anulación.</Aviso>}
        {!v.anulada && v.solicitud !== 'pendiente' && (
          <Boton tono="rojo" onClick={() => setPide(true)}>
            Pedir que se anule
          </Boton>
        )}
      </div>
      {pide && (
        <Pedido
          titulo="¿Por qué hay que anularla?"
          tipo="anulacion"
          order={v.id}
          cerrar={() => setPide(false)}
          listo={() => {
            setPide(false);
            setVenta({ ...v, solicitud: 'pendiente' });
          }}
        />
      )}
    </Pantalla>
  );
}

function Pedido({
  titulo,
  tipo,
  order,
  conMonto,
  cerrar,
  listo,
}: {
  titulo: string;
  tipo: 'anulacion' | 'correccion' | 'retiro' | 'gasto';
  order?: string;
  conMonto?: boolean;
  cerrar: () => void;
  listo: () => void;
}) {
  const [detalle, setDetalle] = useState('');
  const [monto, setMonto] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} className="fixed inset-0 z-40 flex items-end bg-navy-dark/60">
      <div className="mx-auto max-h-[95dvh] w-full max-w-xl space-y-4 overflow-y-auto rounded-t-3xl bg-cream p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        {conMonto && <Importe label="¿Cuánto?" valor={monto} onChange={setMonto} />}
        <label className="block">
          <span className="mb-2 block text-xl font-bold">{titulo}</span>
          <textarea
            value={detalle}
            maxLength={500}
            onChange={(e) => setDetalle(e.target.value)}
            rows={3}
            className="w-full rounded-2xl border-2 border-navy/25 bg-white p-4 text-xl outline-none focus:border-navy"
          />
        </label>
        {error && <Aviso tono="mal">{error}</Aviso>}
        <Boton
          disabled={enviando || detalle.trim().length < 3 || (conMonto && !monto)}
          onClick={async () => {
            if (enviando) return;
            setEnviando(true);
            try {
              await pedir('solicitar', { p_tipo: tipo, p_detalle: detalle, p_order: order ?? null, p_monto: monto });
              listo();
            } catch (e) {
              setError(mensaje(e));
              setEnviando(false);
            }
          }}
        >
          {enviando ? 'Enviando…' : 'Mandarle el pedido a Manuel'}
        </Boton>
        <Boton tono="blanco" onClick={cerrar}>
          Volver
        </Boton>
      </div>
    </div>
  );
}

interface DatosGanancias {
  comision: number;
  hoy: { sueldo: number; prendas: number; comisiones: number; total: number };
  jornadas: { id: string; fecha: string; estado: string; pagada: boolean; prendas: number; comisiones: number; total: number }[];
  por_cobrar: number;
  pagos: { fecha: string; total: number; jornadas: number }[];
}

export function Ganancias({ caja }: { caja: Caja }) {
  const { data, error } = useGuardado<DatosGanancias>('ganancias');
  return (
    <Pantalla titulo="Mis ganancias" volver={caja.volver}>
      {error && (
        <div className="mb-4">
          <Aviso tono="ojo">{error}</Aviso>
        </div>
      )}
      {!data && !error && <p className="text-xl font-semibold">Haciendo la cuenta…</p>}
      {data && (
        <>
          <div className="rounded-3xl bg-navy p-5 text-cream">
            <p className="text-xl font-semibold">Hoy ganaste</p>
            <p className="text-6xl font-bold tabular-nums">{pesos(data.hoy.total)}</p>
          </div>
          <div className="mt-3 rounded-2xl bg-white px-4 py-2 shadow-soft">
            <Fila t="Sueldo fijo de hoy" v={pesos(data.hoy.sueldo)} />
            <Fila t="Prendas vendidas" v={String(data.hoy.prendas)} />
            <Fila t="Comisión por prenda" v={pesos(data.comision)} />
            <Fila t="Comisiones de hoy" v={pesos(data.hoy.comisiones)} />
          </div>
          {data.hoy.sueldo === 0 && (
            <p className="mt-3 text-lg">El sueldo fijo del día ({pesos(caja.estado.sueldo_diario)}) se suma al abrir la caja.</p>
          )}
          {caja.estado.comision_pendiente.length > 0 && (
            <p className="mt-3 text-lg">
              Falta definir si pagan comisión: {caja.estado.comision_pendiente.join(', ')}. Por ahora no suman.
            </p>
          )}

          <h2 className="mb-2 mt-7 text-2xl font-bold">Te falta cobrar</h2>
          <div className="rounded-2xl bg-white p-4 shadow-soft">
            <p className="text-4xl font-bold tabular-nums">{pesos(data.por_cobrar)}</p>
            <p className="text-base text-[#101820]/70">El sueldo de una jornada se suma acá cuando cerrás la caja.</p>
          </div>

          <h2 className="mb-2 mt-7 text-2xl font-bold">Días trabajados</h2>
          {data.jornadas.length === 0 && <p className="text-lg">Todavía no hay jornadas.</p>}
          <ul className="space-y-2">
            {data.jornadas.map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-soft">
                <span>
                  <span className="block text-lg font-bold">{dia(j.fecha)}</span>
                  <span className="text-base text-[#101820]/70">
                    {j.prendas} {j.prendas === 1 ? 'prenda' : 'prendas'} ·{' '}
                    {j.estado === 'abierta' ? 'En curso' : j.pagada ? 'Pagada' : 'Por cobrar'}
                  </span>
                </span>
                <span className="text-xl font-bold tabular-nums">{pesos(j.total)}</span>
              </li>
            ))}
          </ul>

          {data.pagos.length > 0 && (
            <>
              <h2 className="mb-2 mt-7 text-2xl font-bold">Pagos que recibiste</h2>
              <ul className="space-y-2">
                {data.pagos.map((p) => (
                  <li key={p.fecha} className="flex justify-between gap-3 rounded-2xl bg-white p-4 text-lg shadow-soft">
                    <span>
                      {dia(p.fecha)} · {p.jornadas} {p.jornadas === 1 ? 'día' : 'días'}
                    </span>
                    <span className="font-bold tabular-nums">{pesos(p.total)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Pantalla>
  );
}

export function SinRegistrar({ caja }: { caja: Caja }) {
  const { pendientes, reintentar, descartar, inicio, ir } = caja;
  const [enviando, setEnviando] = useState(false);
  const [borrar, setBorrar] = useState<string | null>(null);
  if (pendientes.length === 0) {
    return (
      <Pantalla titulo="Ventas sin registrar" volver={inicio}>
        <div className="space-y-4">
          <Aviso tono="bien">Listo. Todas las ventas quedaron registradas.</Aviso>
          <Boton onClick={() => ir({ p: 'elegir' })}>Realizar otra venta</Boton>
          <Boton tono="blanco" onClick={() => ir({ p: 'ventas' })}>
            Ver mis ventas
          </Boton>
        </div>
      </Pantalla>
    );
  }
  return (
    <Pantalla
      titulo="Ventas sin registrar"
      volver={inicio}
      pie={
        <Boton
          disabled={enviando}
          onClick={async () => {
            setEnviando(true);
            await reintentar();
            setEnviando(false);
          }}
        >
          {enviando ? 'Probando…' : 'Probar de nuevo'}
        </Boton>
      }
    >
      <Aviso tono="ojo">
        Se cortó internet y la venta todavía no está confirmada. Quedó guardada en este teléfono y se registra sola cuando
        vuelva la conexión. No la cargues de nuevo.
      </Aviso>
      <ul className="mt-4 space-y-3">
        {pendientes.map((i) => (
          <li key={i.clave} className="rounded-2xl bg-white p-4 shadow-soft">
            <p className="flex justify-between text-2xl font-bold tabular-nums">
              {pesos(i.total)} <span className="text-lg font-semibold">{hora(i.hora)}</span>
            </p>
            <p className="text-lg">{i.lineas.map((l) => `${l.cantidad} x ${nombreConTalle(l.nombre, l.talle)}`).join(', ')}</p>
            <p className="text-lg text-[#101820]/70">{i.medio === 'cash' ? 'Efectivo' : 'Transferencia'}</p>
            {i.error && (
              <div className="mt-3 space-y-3">
                <Aviso tono="mal">No se pudo registrar: {i.error} Hablalo con Manuel.</Aviso>
                {borrar === i.clave ? (
                  <Boton tono="rojo" onClick={() => descartar(i.clave)}>
                    Sí, sacarla de la lista
                  </Boton>
                ) : (
                  <Boton tono="blanco" onClick={() => setBorrar(i.clave)}>
                    Ya lo resolví, sacarla
                  </Boton>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <h2 className="mb-2 mt-6 text-xl font-bold">Mientras no haya internet</h2>
      <ol className="list-decimal space-y-2 pl-6 text-lg">
        <li>En efectivo: cobrá y entregá solo si tenés la prenda en la mano.</li>
        <li>Con transferencia: no entregues. No hay forma de saber si entró la plata.</li>
        <li>Anotá en un papel qué vendiste y cuánto cobraste.</li>
        <li>No borres la app ni los datos del navegador hasta que esta lista quede vacía.</li>
      </ol>
    </Pantalla>
  );
}

export function Ayuda({ caja }: { caja: Caja }) {
  const { estado, pendientes } = caja;
  const { promo, categories } = estado.comercial;
  const [pide, setPide] = useState<'correccion' | 'retiro' | 'gasto' | null>(null);
  const [enviado, setEnviado] = useState(false);
  const [salir, setSalir] = useState<string | null>(null);
  const temas: [string, React.ReactNode][] = [
    [
      'Cómo hacer una venta',
      <ol key="v" className="list-decimal space-y-1 pl-6">
        <li>Tocá Nueva venta y elegí el producto.</li>
        <li>Elegí el talle.</li>
        <li>Si lleva algo más, agregalo. La promo se descuenta sola.</li>
        <li>Tocá Cobrar y elegí efectivo o transferencia.</li>
      </ol>,
    ],
    [
      'Cobrar en efectivo',
      <p key="e">Escribí cuánta plata te dieron. La app te dice el vuelto. Contalo delante del cliente y confirmá.</p>,
    ],
    [
      'Cobrar por transferencia',
      <>
        <p>
          El alias es <strong className="break-all">{estado.transferencia.alias ?? 'sin cargar'}</strong>, a nombre de{' '}
          {estado.transferencia.titular}. Cuando transfiera, tocá “Ya transfirió”.
        </p>
        {estado.transferencia.alias && <Copiar texto={estado.transferencia.alias} />}
      </>,
    ],
    [
      'Cómo sé si la transferencia entró',
      <p key="t">
        Lo confirma Manuel desde su cuenta. La pantalla cambia sola a verde y ahí entregás. Una captura del cliente no
        sirve. Las prendas quedan guardadas {estado.reserva_horas} horas.
      </p>,
    ],
    [
      'Qué vendemos y cuánto sale',
      <ul key="p" className="space-y-1">
        {categories.map((c) => (
          <li key={c.key} className="flex justify-between gap-3">
            <span>{c.label}</span>
            <strong className="tabular-nums">{pesos(c.price)}</strong>
          </li>
        ))}
      </ul>,
    ],
    [
      'Cómo funciona la promo',
      promo.active ? (
        <p>
          Llevando {promo.min_qty} o más prendas, se descuentan {pesos(promo.amount)} en cada una. Se pueden mezclar modelos
          y talles.
          {categories.some((c) => !c.promo) &&
            ` No entran: ${categories
              .filter((c) => !c.promo)
              .map((c) => c.label)
              .join(', ')}.`}{' '}
          No hay otros descuentos.
        </p>
      ) : (
        <p>Hoy no hay ninguna promo activa.</p>
      ),
    ],
    [
      'Qué es calidad jugador',
      <p key="j">Es la versión como la que se usa en la cancha: tela liviana y calce más ajustado al cuerpo.</p>,
    ],
    ['Qué es la colección ICON', <p key="i">Camisetas de estilo retro, pensadas para vestir todos los días.</p>],
    [
      'Importadas y nacionales',
      <p key="n">
        Todo es importado de alta calidad, menos la Argentina 2006, que es la única camiseta nacional. No son productos
        oficiales: si preguntan, decilo.
      </p>,
    ],
    ['Kits de niños', <p key="k">Traen camiseta y short. El kit completo cuenta como una sola prenda.</p>],
    ['Pelotas', <p key="b">Son réplicas de la pelota del Mundial.</p>],
    [
      'Cambios y devoluciones',
      <>
        <p>Si la prenda tiene una falla, el cliente puede reclamar siempre: tomá sus datos y avisale a Manuel.</p>
        <p>
          Si compró en persona y quiere cambiar el talle, hace falta que esté sin uso y con etiqueta. Consultalo con Manuel.
        </p>
        <p>Si compró por la web, puede arrepentirse dentro de los 10 días de recibirla, sin dar explicaciones.</p>
      </>,
    ],
    [
      'Cómo cerrar la caja',
      <p key="c">Tocá Cerrar caja, contá los billetes, escribí el total y revisá el resumen. Si no coincide, contá otra vez. Cerrala siempre antes de irte: a las 23:30 se cierra sola y queda sin contar.</p>,
    ],
    [
      'Algo salió mal',
      <>
        <p>Si se corta internet, la venta queda guardada en el teléfono y se registra sola. No la cargues dos veces.</p>
        <p>Si te equivocaste en una venta, entrá a Mis ventas, tocala y pedí que se anule.</p>
      </>,
    ],
  ];

  return (
    <Pantalla titulo="Ayuda" volver={caja.volver}>
      <div className="space-y-2">
        {temas.map(([t, c]) => (
          <details key={t} className="group rounded-2xl bg-white shadow-soft">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 text-xl font-bold [&::-webkit-details-marker]:hidden">
              {t}
              <span className="text-3xl transition group-open:rotate-45">+</span>
            </summary>
            <div className="space-y-3 px-4 pb-4 text-lg leading-snug">{c}</div>
          </details>
        ))}
      </div>

      <h2 className="mb-2 mt-7 text-2xl font-bold">Pedirle algo a Manuel</h2>
      {enviado && (
        <div className="mb-3">
          <Aviso tono="bien">Pedido enviado.</Aviso>
        </div>
      )}
      <div className="space-y-3">
        <Boton tono="blanco" onClick={() => setPide('correccion')}>
          Corregir un error
        </Boton>
        {estado.jornada && (
          <>
            <Boton tono="blanco" onClick={() => setPide('retiro')}>
              Sacar plata de la caja
            </Boton>
            <Boton tono="blanco" onClick={() => setPide('gasto')}>
              Pagar un gasto con la caja
            </Boton>
          </>
        )}
      </div>
      {pide && (
        <Pedido
          tipo={pide}
          conMonto={pide !== 'correccion'}
          titulo={pide === 'correccion' ? '¿Qué hay que corregir?' : '¿Para qué es?'}
          cerrar={() => setPide(null)}
          listo={() => {
            setPide(null);
            setEnviado(true);
          }}
        />
      )}

      <h2 className="mb-2 mt-7 text-2xl font-bold">Tener la app en el teléfono</h2>
      <p className="text-lg leading-snug">
        iPhone: en Safari tocá Compartir y “Agregar a inicio”. Android: en Chrome abrí el menú de tres puntos y tocá
        “Instalar app” o “Agregar a la pantalla principal”.
      </p>

      <div className="mt-7">
        <Boton
          tono="rojo"
          onClick={async () => {
            if (pendientes.length) return setSalir('Primero tienen que registrarse las ventas pendientes.');
            await createClient().auth.signOut();
            ['estado', 'catalogo', 'carrito', 'ventas', 'ganancias'].forEach((k) => guardar(k, null));
            window.location.assign('/admin/login?redirect=/vendedor');
          }}
        >
          Salir de mi cuenta
        </Boton>
        {salir && <p className="mt-2 text-lg font-semibold">{salir}</p>}
      </div>
    </Pantalla>
  );
}
