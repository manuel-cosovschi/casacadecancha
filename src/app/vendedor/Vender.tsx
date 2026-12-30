'use client';

import { useEffect, useMemo, useState } from 'react';
import { descuentoLinea, mensajePromo } from '@/lib/promo';
import { FILTROS } from '@/lib/categorias';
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
  mensaje,
  nombreConTalle,
  pedir,
  pesos,
  sinTalle,
  type Producto,
  type Venta,
} from './base';

const plano = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function Buscador({
  catalogo,
  children,
}: {
  catalogo: Producto[];
  children: (lista: Producto[]) => React.ReactNode;
}) {
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<string | null>(null);
  const hay = useMemo(() => FILTROS.filter((f) => catalogo.some((p) => p.filtro === f.key)), [catalogo]);
  const lista = useMemo(() => {
    const palabras = plano(q).split(/\s+/).filter(Boolean);
    return catalogo.filter(
      (p) => (!filtro || p.filtro === filtro) && palabras.every((w) => plano(p.nombre).includes(w)),
    );
  }, [catalogo, q, filtro]);

  return (
    <>
      <label className="mb-3 flex items-center gap-2 rounded-2xl border-2 border-navy/20 bg-white px-4 focus-within:border-navy">
        <Icono n="buscar" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Equipo, modelo o número"
          aria-label="Buscar por equipo, modelo o número"
          className="h-14 w-full min-w-0 bg-transparent text-xl outline-none"
        />
      </label>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtros">
        {[{ key: null, label: 'Todo' }, ...hay].map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={filtro === f.key}
            onClick={() => setFiltro(f.key)}
            className={cn(
              'min-h-14 rounded-full px-5 text-lg font-bold',
              filtro === f.key ? 'bg-navy text-cream' : 'bg-white text-navy shadow-soft',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="py-10 text-center text-xl font-semibold text-[#101820]/70">
          {catalogo.length === 0 ? 'Todavía no hay productos cargados.' : 'No encontramos nada con eso.'}
        </p>
      ) : (
        children(lista)
      )}
    </>
  );
}

export function Elegir({ caja }: { caja: Caja }) {
  const { catalogo, carrito, setCarrito, cuenta, estado, ir, volver, quedan } = caja;
  const [elegido, setElegido] = useState<Producto | null>(null);
  const total = (p: Producto) => p.talles.reduce((a, t) => a + quedan(t.id), 0);
  const aviso = mensajePromo(cuenta, estado.comercial.promo);

  function agregar(p: Producto, id: string) {
    const t = p.talles.find((x) => x.id === id);
    if (!t || quedan(id) < 1) return;
    const ya = carrito.find((l) => l.id === id);
    setCarrito(
      ya
        ? carrito.map((l) => (l.id === id ? { ...l, cantidad: l.cantidad + 1 } : l))
        : [
            ...carrito,
            {
              id,
              producto: p.id,
              nombre: p.nombre,
              talle: t.talle,
              precio: p.precio,
              promo: p.promo,
              foto: p.foto,
              quedan: t.quedan,
              cantidad: 1,
            },
          ],
    );
    setElegido(null);
  }

  return (
    <Pantalla
      titulo="¿Qué vendés?"
      volver={volver}
      pie={
        cuenta.unidades > 0 && (
          <>
            {aviso && <p className="text-center text-base font-bold text-green-800">{aviso}</p>}
            <Boton tono="celeste" onClick={() => ir({ p: 'cobrar' })} className="justify-between">
              <span className="flex items-center gap-2">
                <Icono n="carro" /> Cobrar ({cuenta.unidades})
              </span>
              <span className="tabular-nums">{pesos(cuenta.total)}</span>
            </Boton>
          </>
        )
      }
    >
      <Buscador catalogo={catalogo}>
        {(lista) => (
          <div className="grid grid-cols-2 gap-3">
            {lista.map((p) => {
              const n = total(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={n === 0}
                  onClick={() =>
                    p.talles.length === 1 && sinTalle(p.talles[0].talle) ? agregar(p, p.talles[0].id) : setElegido(p)
                  }
                  className="flex flex-col overflow-hidden rounded-2xl bg-white text-left shadow-soft active:scale-[0.98] disabled:opacity-50"
                >
                  <Foto src={p.foto} className="aspect-square w-full" />
                  <span className="flex flex-1 flex-col gap-1 p-3">
                    <span className="flex-1 text-lg font-semibold leading-tight">{p.nombre}</span>
                    <span className="text-2xl font-bold tabular-nums text-navy">{pesos(p.precio)}</span>
                    <span className={cn('text-base font-semibold', n === 0 ? 'text-red-700' : 'text-green-800')}>
                      {n === 0 ? 'Sin stock' : n === 1 ? 'Queda 1' : `Quedan ${n}`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Buscador>

      {elegido && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Elegí el talle de ${elegido.nombre}`}
          className="fixed inset-0 z-40 flex items-end bg-navy-dark/60"
          onClick={() => setElegido(null)}
        >
          <div
            className="mx-auto max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-cream p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center gap-4">
              <Foto src={elegido.foto} className="h-24 w-24 shrink-0 rounded-xl" />
              <div>
                <p className="text-xl font-bold leading-tight">{elegido.nombre}</p>
                <p className="text-2xl font-bold tabular-nums text-navy">{pesos(elegido.precio)}</p>
              </div>
            </div>
            <p className="mb-3 text-2xl font-bold">Elegí el talle</p>
            <div className="grid grid-cols-2 gap-3">
              {elegido.talles.map((t) => {
                const n = quedan(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={n === 0}
                    onClick={() => agregar(elegido, t.id)}
                    className="flex min-h-24 flex-col items-center justify-center rounded-2xl bg-navy px-2 text-cream active:scale-[0.98] disabled:bg-navy/15 disabled:text-navy/60"
                  >
                    <span className="text-3xl font-bold">{sinTalle(t.talle) ? 'Agregar' : t.talle}</span>
                    <span className="text-base font-semibold">
                      {n === 0 ? 'Sin stock' : n === 1 ? 'Queda 1' : `Quedan ${n}`}
                    </span>
                  </button>
                );
              })}
            </div>
            <Boton tono="blanco" className="mt-4" onClick={() => setElegido(null)}>
              Volver
            </Boton>
          </div>
        </div>
      )}
    </Pantalla>
  );
}

export function Cobrar({ caja }: { caja: Caja }) {
  const { carrito, setCarrito, cuenta, estado, ir, volver, inicio, quedan } = caja;
  const promo = estado.comercial.promo;
  const aviso = mensajePromo(cuenta, promo);
  const cambiar = (id: string, n: number) =>
    setCarrito(carrito.map((l) => (l.id === id ? { ...l, cantidad: n } : l)).filter((l) => l.cantidad > 0));

  if (carrito.length === 0) {
    return (
      <Pantalla titulo="Cobrar" volver={inicio}>
        <p className="mb-5 text-xl font-semibold">No hay productos en esta venta.</p>
        <Boton onClick={() => ir({ p: 'elegir' })}>Elegir productos</Boton>
      </Pantalla>
    );
  }

  return (
    <Pantalla
      titulo="Cobrar"
      volver={volver}
      pie={
        <>
          <div className="flex items-baseline justify-between">
            <span className="text-xl font-bold">Total</span>
            <span className="text-4xl font-bold tabular-nums">{pesos(cuenta.total)}</span>
          </div>
          <Boton tono="verde" className="min-h-20 text-2xl" onClick={() => ir({ p: 'efectivo' })}>
            <Icono n="plata" size={34} /> EFECTIVO
          </Boton>
          <Boton className="min-h-20 text-2xl" onClick={() => ir({ p: 'transferencia' })}>
            <Icono n="banco" size={34} /> TRANSFERENCIA
          </Boton>
        </>
      }
    >
      <ul className="space-y-3">
        {carrito.map((l) => {
          const d = descuentoLinea({ price: l.precio, quantity: l.cantidad, promo: l.promo }, cuenta.aplica, promo);
          return (
            <li key={l.id} className="rounded-2xl bg-white p-3 shadow-soft">
              <div className="flex gap-3">
                <Foto src={l.foto} className="h-20 w-20 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold leading-tight">{l.nombre}</p>
                  {!sinTalle(l.talle) && <p className="text-lg">Talle {l.talle}</p>}
                  <p className="text-lg font-bold tabular-nums">
                    {d > 0 && (
                      <s className="mr-2 font-normal text-[#101820]/60">{pesos(l.precio * l.cantidad)}</s>
                    )}
                    {pesos(l.precio * l.cantidad - d)}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => cambiar(l.id, 0)}
                  className="flex min-h-14 items-center gap-2 px-2 text-lg font-bold text-red-700"
                >
                  <Icono n="borrar" size={24} /> Sacar
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Uno menos de ${l.nombre}`}
                    disabled={l.cantidad === 1}
                    onClick={() => cambiar(l.id, l.cantidad - 1)}
                    className="h-14 w-14 rounded-xl bg-navy/10 text-3xl font-bold disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="w-10 text-center text-2xl font-bold tabular-nums">{l.cantidad}</span>
                  <button
                    type="button"
                    aria-label={`Uno más de ${l.nombre}`}
                    disabled={quedan(l.id) < 1}
                    onClick={() => cambiar(l.id, l.cantidad + 1)}
                    className="h-14 w-14 rounded-xl bg-navy/10 text-3xl font-bold disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <Boton tono="blanco" className="mt-3" onClick={() => ir({ p: 'elegir' })}>
        <Icono n="mas" /> Agregar otro producto
      </Boton>
      {aviso && (
        <div className="mt-4">
          <Aviso tono={cuenta.aplica ? 'bien' : 'info'}>{aviso}</Aviso>
        </div>
      )}
      <div className="mt-3">
        <Fila t="Precio original" v={pesos(cuenta.subtotal)} />
        {cuenta.descuento > 0 && <Fila t="Descuento" v={`-${pesos(cuenta.descuento)}`} />}
      </div>
    </Pantalla>
  );
}

export function Efectivo({ caja }: { caja: Caja }) {
  const { cuenta, volver, confirmar, carrito, ir } = caja;
  const [recibido, setRecibido] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const vuelto = recibido == null ? null : recibido - cuenta.total;
  // Los billetes con los que es probable que paguen.
  const billetes = [10000, 20000, 50000, 100000]
    .map((b) => Math.ceil(cuenta.total / b) * b)
    .filter((n, i, a) => n > cuenta.total && a.indexOf(n) === i)
    .slice(0, 3);

  async function cobrar() {
    if (enviando || vuelto == null || vuelto < 0) return;
    setEnviando(true);
    setError(await confirmar('cash', recibido));
    setEnviando(false);
  }

  if (carrito.length === 0 && !enviando) {
    return (
      <Pantalla titulo="Efectivo" volver={volver}>
        <Boton onClick={() => ir({ p: 'elegir' })}>Empezar una venta</Boton>
      </Pantalla>
    );
  }

  return (
    <Pantalla
      titulo="Efectivo"
      volver={enviando ? undefined : volver}
      pie={
        <>
          {vuelto != null && vuelto > 0 && (
            <div className="rounded-2xl bg-navy px-4 py-3 text-center text-cream" role="status">
              <p className="text-lg font-semibold">Tenés que dar de vuelto</p>
              <p className="text-6xl font-bold leading-none tabular-nums">{pesos(vuelto)}</p>
            </div>
          )}
          <Boton tono="verde" className="min-h-20 text-2xl" disabled={enviando || vuelto == null || vuelto < 0} onClick={cobrar}>
            {enviando ? 'Registrando…' : 'Confirmar venta'}
          </Boton>
        </>
      }
    >
      <p className="text-xl font-semibold">Total a cobrar</p>
      <p className="mb-5 text-5xl font-bold tabular-nums">{pesos(cuenta.total)}</p>
      <Importe label="¿Cuánto efectivo recibiste?" valor={recibido} onChange={setRecibido} />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Boton tono="celeste" onClick={() => setRecibido(cuenta.total)}>
          Importe exacto
        </Boton>
        {billetes.map((b) => (
          <Boton key={b} tono="blanco" onClick={() => setRecibido(b)}>
            {pesos(b)}
          </Boton>
        ))}
      </div>
      <div className="mt-5" aria-live="polite">
        {error && <Aviso tono="mal">{error}</Aviso>}
        {vuelto === 0 && <Aviso tono="bien">Está justo. No hay que dar vuelto.</Aviso>}
        {vuelto != null && vuelto < 0 && <Aviso tono="ojo">Faltan {pesos(-vuelto)}.</Aviso>}
      </div>
    </Pantalla>
  );
}

export function Copiar({ texto }: { texto: string }) {
  const [ok, setOk] = useState<boolean | null>(null);
  return (
    <>
      <Boton
        tono="celeste"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            setOk(true);
          } catch {
            setOk(false);
          }
        }}
      >
        <Icono n={ok ? 'ok' : 'copiar'} /> {ok ? '¡Copiado!' : 'Copiar alias'}
      </Boton>
      {ok === false && <p className="mt-2 text-lg font-semibold">No se pudo copiar. Dictale el alias.</p>}
    </>
  );
}

export function Transferencia({ caja }: { caja: Caja }) {
  const { cuenta, volver, confirmar, estado, carrito, ir } = caja;
  const { alias, titular } = estado.transferencia;
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (carrito.length === 0 && !enviando) {
    return (
      <Pantalla titulo="Transferencia" volver={volver}>
        <Boton onClick={() => ir({ p: 'elegir' })}>Empezar una venta</Boton>
      </Pantalla>
    );
  }
  return (
    <Pantalla
      titulo="Transferencia"
      volver={enviando ? undefined : volver}
      pie={
        <Boton
          className="min-h-20 text-2xl"
          disabled={enviando || !alias}
          onClick={async () => {
            if (enviando) return;
            setEnviando(true);
            setError(await confirmar('transfer', null));
            setEnviando(false);
          }}
        >
          {enviando ? 'Registrando…' : 'Ya transfirió'}
        </Boton>
      }
    >
      <p className="text-xl font-semibold">Tiene que transferir</p>
      <p className="mb-4 text-5xl font-bold tabular-nums">{pesos(cuenta.total)}</p>
      {alias ? (
        <div className="space-y-3 rounded-2xl bg-white p-4 shadow-soft">
          <p className="text-lg">Alias</p>
          <p className="break-all text-3xl font-bold leading-tight">{alias}</p>
          <p className="text-lg">
            Titular: <strong>{titular}</strong>
          </p>
          <Copiar texto={alias} />
        </div>
      ) : (
        <Aviso tono="mal">Falta cargar el alias. Avisale a Manuel y cobrá en efectivo.</Aviso>
      )}
      <div className="mt-4 space-y-3">
        <Aviso tono="ojo">
          Una captura de pantalla no confirma el pago. Entregá la prenda recién cuando la app diga que la plata entró.
        </Aviso>
        {error && <Aviso tono="mal">{error}</Aviso>}
      </div>
    </Pantalla>
  );
}

/** Trae una venta y, mientras el pago no esté confirmado, la va mirando. */
export function useVenta(caja: Caja, id: string) {
  const [venta, setVenta] = useState<Venta | null>(() => caja.ventaReciente(id));
  const [error, setError] = useState<string | null>(null);
  const espera = !venta || (['pending_payment', 'payment_review'].includes(venta.pago) && !venta.anulada);
  useEffect(() => {
    if (!espera) return;
    let vivo = true;
    const traer = () =>
      pedir<Venta>('venta', { p_id: id })
        .then((v) => {
          if (!vivo) return;
          setVenta(v);
          setError(null);
        })
        .catch((e) => vivo && setError(mensaje(e)));
    if (!venta) traer();
    const t = setInterval(traer, 6000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, espera]);
  return { venta, error, setVenta };
}

export function Exito({ caja, id }: { caja: Caja; id: string }) {
  const { venta: v, error } = useVenta(caja, id);
  if (!v) {
    return (
      <Pantalla titulo="Venta" volver={caja.inicio}>
        {error ? <Aviso tono="mal">{error}</Aviso> : <p className="text-xl font-semibold">Buscando la venta…</p>}
      </Pantalla>
    );
  }
  const cobrada = v.pago === 'paid' && !v.anulada;
  const cancelada = v.anulada || ['rejected', 'cancelled', 'refunded'].includes(v.pago);
  return (
    <div
      className={cn(
        'flex min-h-dvh flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-[calc(env(safe-area-inset-top)+2rem)]',
        cobrada ? 'bg-green-800 text-white' : cancelada ? 'bg-red-900 text-white' : 'bg-amber-200 text-amber-950',
      )}
    >
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col">
        <div className="flex flex-1 flex-col items-center justify-center text-center" role="status">
          <Icono n={cobrada ? 'ok' : cancelada ? 'alerta' : 'reloj'} size={96} />
          <h1 className="mt-3 text-4xl font-bold leading-tight">
            {cobrada
              ? v.medio === 'transfer'
                ? '¡Entró la plata! Ya podés entregar.'
                : '¡Venta registrada correctamente!'
              : cancelada
                ? 'Esta venta se canceló.'
                : 'Esperando confirmación de transferencia.'}
          </h1>
          <p className="mt-4 text-5xl font-bold tabular-nums">{pesos(v.total)}</p>
          {cobrada && (v.vuelto ?? 0) > 0 && (
            <p className="mt-4 rounded-2xl bg-white px-6 py-3 text-3xl font-bold text-green-900">
              Vuelto: {pesos(v.vuelto!)}
            </p>
          )}
          {!cobrada && !cancelada && (
            <p className="mt-4 text-xl font-semibold leading-snug">
              No entregues todavía. Le avisamos a Manuel y esta pantalla cambia sola cuando confirme.
              {v.stock === 'released' && ' La reserva se venció: hablá con Manuel antes de entregar.'}
            </p>
          )}
          <p className="mt-4 text-lg opacity-90">
            {v.items.map((i) => `${i.cantidad} x ${nombreConTalle(i.nombre, i.talle)}`).join(' · ')}
          </p>
        </div>
        <div className="mt-6 space-y-3">
          <Boton
            tono="celeste"
            className="min-h-20 text-2xl"
            onClick={() => {
              caja.inicio();
              caja.ir({ p: 'elegir' });
            }}
          >
            <Icono n="mas" size={34} /> Realizar otra venta
          </Boton>
          {!cancelada && (
            <Boton tono="blanco" onClick={() => compartir(v)}>
              <Icono n="compartir" /> Compartir comprobante
            </Boton>
          )}
          <button type="button" onClick={caja.inicio} className="min-h-14 w-full text-lg font-bold underline">
            Ir al inicio
          </button>
        </div>
      </div>
    </div>
  );
}
