'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cuentaCarrito } from '@/lib/promo';
import { cn } from '@/lib/utils';
import {
  Boton,
  ErrorCaja,
  Icono,
  Pantalla,
  guardar,
  leer,
  mensaje,
  pedir,
  pesos,
  useConexion,
  type Estado,
  type Linea,
  type Producto,
  type Venta,
} from './base';
import { AbrirCaja, CerrarCaja } from './Caja';
import { Ayuda, DetalleVenta, Ganancias, Precios, Stock, SinRegistrar, Ventas } from './Consultas';
import { Cobrar, Efectivo, Elegir, Exito, Transferencia } from './Vender';

/** Una venta que se tocó "confirmar" pero que la base todavía no confirmó. */
export interface Intento {
  clave: string;
  jornada: string;
  hora: string;
  medio: 'cash' | 'transfer';
  recibido: number | null;
  total: number;
  lineas: Linea[];
  /** La base la rechazó: reintentar igual no sirve, hay que resolverla. */
  error?: string;
}

export type Ruta =
  | { p: 'inicio' | 'elegir' | 'cobrar' | 'efectivo' | 'transferencia' }
  | { p: 'stock' | 'precios' | 'ventas' | 'ganancias' | 'ayuda' | 'abrir' | 'cerrar' | 'pendientes' }
  | { p: 'exito' | 'venta'; id: string };

export interface Caja {
  estado: Estado;
  catalogo: Producto[];
  carrito: Linea[];
  setCarrito: (l: Linea[]) => void;
  cuenta: ReturnType<typeof cuentaCarrito>;
  pendientes: Intento[];
  conexion: boolean;
  ir: (r: Ruta) => void;
  volver: () => void;
  inicio: () => void;
  setEstado: (e: Estado) => void;
  recargar: () => Promise<void>;
  confirmar: (medio: 'cash' | 'transfer', recibido: number | null) => Promise<string | null>;
  reintentar: () => Promise<void>;
  descartar: (clave: string) => void;
  /** Unidades que se pueden sumar todavía de una variante. */
  quedan: (id: string) => number;
  ventaReciente: (id: string) => Venta | null;
}

export function App() {
  const conexion = useConexion();
  const [estado, setEstadoRaw] = useState<Estado | null>(null);
  const [catalogo, setCatalogo] = useState<Producto[]>([]);
  const [carrito, setCarritoRaw] = useState<Linea[]>([]);
  const [pendientes, setPendientesRaw] = useState<Intento[]>([]);
  const [ruta, setRuta] = useState<Ruta>({ p: 'inicio' });
  const [error, setError] = useState<unknown>(null);
  const recientes = useRef(new Map<string, Venta>());
  // La cola se lee y se escribe acá y no del estado de React: dos reintentos
  // cruzados no pueden pisarse ni perder una venta.
  const cola = useRef<Intento[]>([]);
  const enviando = useRef(false);

  const setEstado = useCallback((e: Estado) => {
    setEstadoRaw(e);
    guardar('estado', e);
  }, []);
  const setCarrito = useCallback((l: Linea[]) => {
    setCarritoRaw(l);
    guardar('carrito', l.length ? l : null);
  }, []);
  const setPendientes = useCallback((l: Intento[]) => {
    cola.current = l;
    setPendientesRaw(l);
    guardar('pendientes', l.length ? l : null);
  }, []);

  /* navegación: el botón "atrás" del teléfono vuelve una pantalla */
  const ir = useCallback((r: Ruta) => {
    window.history.pushState({ ruta: r }, '');
    setRuta(r);
    window.scrollTo(0, 0);
  }, []);
  const inicio = useCallback(() => {
    window.history.replaceState({ ruta: { p: 'inicio' } }, '');
    setRuta({ p: 'inicio' });
    window.scrollTo(0, 0);
  }, []);
  const volver = useCallback(() => {
    if (window.history.state?.ruta && window.history.state.ruta.p !== 'inicio') window.history.back();
    else inicio();
  }, [inicio]);
  useEffect(() => {
    const atras = (e: PopStateEvent) => {
      setRuta((e.state?.ruta as Ruta) ?? { p: 'inicio' });
      window.scrollTo(0, 0);
    };
    addEventListener('popstate', atras);
    return () => removeEventListener('popstate', atras);
  }, []);

  const recargar = useCallback(async () => {
    try {
      const [e, c] = await Promise.all([pedir<Estado>('estado'), pedir<Producto[]>('catalogo')]);
      setEstado(e);
      setCatalogo(c);
      guardar('catalogo', c);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [setEstado]);

  /* arranque: primero lo guardado, así abre al toque, y después lo de verdad */
  useEffect(() => {
    setEstadoRaw(leer<Estado>('estado'));
    setCatalogo(leer<Producto[]>('catalogo') ?? []);
    setCarritoRaw(leer<Linea[]>('carrito') ?? []);
    cola.current = leer<Intento[]>('pendientes') ?? [];
    setPendientesRaw(cola.current);
    recargar();
    navigator.serviceWorker?.register('/sw.js', { scope: '/' }).catch(() => {});
    navigator.storage?.persist?.().catch(() => {});
  }, [recargar]);

  /* stock al día: cada 20 segundos y al volver a la app */
  useEffect(() => {
    const ver = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) recargar();
    };
    const t = setInterval(ver, 20000);
    document.addEventListener('visibilitychange', ver);
    addEventListener('online', ver);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', ver);
      removeEventListener('online', ver);
    };
  }, [recargar]);

  const registrar = useCallback(async (i: Intento) => {
    const v = await pedir<Venta>('vender', {
      p_items: i.lineas.map((l) => ({ variant_id: l.id, quantity: l.cantidad })),
      p_medio: i.medio,
      p_clave: i.clave,
      p_total: i.total,
      p_recibido: i.recibido,
    });
    recientes.current.set(v.id, v);
    return v;
  }, []);

  /**
   * Se anota ANTES de mandarla y se borra recién cuando la base contestó. Si se
   * corta en el medio, se reintenta con la misma clave: si había entrado, la base
   * devuelve esa misma venta en vez de hacer otra.
   */
  const confirmar = useCallback(
    async (medio: 'cash' | 'transfer', recibido: number | null) => {
      if (enviando.current || !estado?.jornada || carrito.length === 0) return null;
      enviando.current = true;
      const i: Intento = {
        clave: crypto.randomUUID(),
        jornada: estado.jornada.id,
        hora: new Date().toISOString(),
        medio,
        recibido,
        total: cuentaCarrito(
          carrito.map((l) => ({ price: l.precio, quantity: l.cantidad, promo: l.promo })),
          estado.comercial.promo,
        ).total,
        lineas: carrito,
      };
      setPendientes([...cola.current, i]);
      try {
        const v = await registrar(i);
        setPendientes(cola.current.filter((x) => x.clave !== i.clave));
        setCarrito([]);
        ir({ p: 'exito', id: v.id });
        recargar();
        return null;
      } catch (e) {
        if (e instanceof ErrorCaja && (e.sinRespuesta || e.codigo === 'SIN_SESION')) {
          setCarrito([]);
          ir({ p: 'pendientes' });
          return null;
        }
        // La base dijo que no: no quedó nada registrado, se corrige y se cobra de nuevo.
        setPendientes(cola.current.filter((x) => x.clave !== i.clave));
        await recargar();
        return mensaje(e);
      } finally {
        enviando.current = false;
      }
    },
    [carrito, estado, ir, recargar, registrar, setCarrito, setPendientes],
  );

  const reintentar = useCallback(async () => {
    if (enviando.current || cola.current.length === 0) return;
    enviando.current = true;
    try {
      for (const i of [...cola.current]) {
        try {
          await registrar(i);
          setPendientes(cola.current.filter((x) => x.clave !== i.clave));
        } catch (e) {
          if (e instanceof ErrorCaja && (e.sinRespuesta || e.codigo === 'SIN_SESION')) break;
          const error = mensaje(e);
          if (i.error !== error) {
            pedir('error', { p_detalle: `Venta sin registrar de ${pesos(i.total)}: ${error}` }).catch(() => {});
          }
          setPendientes(cola.current.map((x) => (x.clave === i.clave ? { ...x, error } : x)));
        }
      }
    } finally {
      enviando.current = false;
    }
    await recargar();
  }, [recargar, registrar, setPendientes]);

  useEffect(() => {
    if (!pendientes.some((p) => !p.error)) return;
    const t = setInterval(() => navigator.onLine && reintentar(), 10000);
    addEventListener('online', reintentar);
    return () => {
      clearInterval(t);
      removeEventListener('online', reintentar);
    };
  }, [pendientes, reintentar]);

  /* El precio del carrito es siempre el del catálogo, no el de cuando se agregó. */
  const alDia = useMemo(
    () =>
      carrito.map((l) => {
        const p = catalogo.find((x) => x.id === l.producto);
        return p ? { ...l, precio: p.precio, promo: p.promo, nombre: p.nombre } : l;
      }),
    [carrito, catalogo],
  );

  const quedan = useCallback(
    (id: string) => {
      const t = catalogo.flatMap((p) => p.talles).find((x) => x.id === id);
      const usadas = [...carrito, ...pendientes.flatMap((p) => p.lineas)]
        .filter((l) => l.id === id)
        .reduce((a, l) => a + l.cantidad, 0);
      return Math.max(0, (t?.quedan ?? 0) - usadas);
    },
    [catalogo, carrito, pendientes],
  );

  if (error instanceof ErrorCaja && (error.codigo === 'SIN_SESION' || error.codigo === 'NO_AUTORIZADO')) {
    return (
      <Pantalla titulo="Casaca de Cancha">
        <p className="mb-5 text-xl font-semibold">{mensaje(error)}</p>
        {pendientes.length > 0 && (
          <p className="mb-5 text-lg">Las ventas sin registrar siguen guardadas en este teléfono.</p>
        )}
        <Boton onClick={() => window.location.assign('/admin/login?redirect=/vendedor')}>Entrar</Boton>
      </Pantalla>
    );
  }
  if (!estado) {
    return (
      <Pantalla titulo="Casaca de Cancha">
        {error ? (
          <>
            <p className="mb-5 text-xl font-semibold">{mensaje(error)}</p>
            <Boton onClick={recargar}>Probar de nuevo</Boton>
          </>
        ) : (
          <p className="text-xl font-semibold">Abriendo…</p>
        )}
      </Pantalla>
    );
  }

  const caja: Caja = {
    estado,
    catalogo,
    carrito: alDia,
    setCarrito,
    cuenta: cuentaCarrito(
      alDia.map((l) => ({ price: l.precio, quantity: l.cantidad, promo: l.promo })),
      estado.comercial.promo,
    ),
    pendientes,
    conexion,
    ir,
    volver,
    inicio,
    setEstado,
    recargar,
    confirmar,
    reintentar,
    descartar: (clave) => setPendientes(cola.current.filter((x) => x.clave !== clave)),
    quedan,
    ventaReciente: (id) => recientes.current.get(id) ?? null,
  };

  const vende = ['elegir', 'cobrar', 'efectivo', 'transferencia'].includes(ruta.p);
  return (
    <>
      {!conexion && (
        <p role="status" className="sticky top-0 z-30 bg-amber-300 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] text-center text-base font-bold text-amber-950">
          Sin conexión. Ves los últimos datos guardados.
        </p>
      )}
      {vende && !estado.jornada ? (
        <AbrirCaja caja={caja} />
      ) : (
        <Vista ruta={ruta} caja={caja} />
      )}
    </>
  );
}

function Vista({ ruta, caja }: { ruta: Ruta; caja: Caja }) {
  switch (ruta.p) {
    case 'elegir':
      return <Elegir caja={caja} />;
    case 'cobrar':
      return <Cobrar caja={caja} />;
    case 'efectivo':
      return <Efectivo caja={caja} />;
    case 'transferencia':
      return <Transferencia caja={caja} />;
    case 'exito':
      return <Exito key={ruta.id} caja={caja} id={ruta.id} />;
    case 'pendientes':
      return <SinRegistrar caja={caja} />;
    case 'stock':
      return <Stock caja={caja} />;
    case 'precios':
      return <Precios caja={caja} />;
    case 'ventas':
      return <Ventas caja={caja} />;
    case 'venta':
      return <DetalleVenta key={ruta.id} caja={caja} id={ruta.id} />;
    case 'ganancias':
      return <Ganancias caja={caja} />;
    case 'ayuda':
      return <Ayuda caja={caja} />;
    case 'abrir':
      return <AbrirCaja caja={caja} />;
    case 'cerrar':
      return <CerrarCaja caja={caja} />;
    default:
      return <Inicio caja={caja} />;
  }
}

function Inicio({ caja }: { caja: Caja }) {
  const { estado, ir, pendientes, carrito } = caja;
  const abierta = !!estado.jornada;
  const secundarios = [
    { p: 'stock', t: 'Ver stock', i: 'stock' },
    { p: 'precios', t: 'Precios y promociones', i: 'precio' },
    { p: 'ventas', t: 'Mis ventas', i: 'ventas' },
    { p: 'ganancias', t: 'Mis ganancias', i: 'plata' },
  ] as const;

  return (
    <div className="flex min-h-dvh flex-col bg-cream text-[#101820]">
      <header className="bg-navy px-4 pb-20 pt-[calc(env(safe-area-inset-top)+1rem)] text-cream">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/favicon.svg" alt="Casaca de Cancha" className="h-12 w-12" />
          <p className="min-w-0 flex-1 truncate text-xl font-bold min-[380px]:text-2xl">Hola, {estado.nombre.split(' ')[0]}</p>
          <button
            type="button"
            onClick={() => ir({ p: 'ayuda' })}
            className="flex min-h-14 items-center gap-2 rounded-full px-3 text-lg font-bold active:bg-white/10"
          >
            <Icono n="ayuda" /> Ayuda
          </button>
        </div>
      </header>

      <main className="mx-auto -mt-16 w-full max-w-xl flex-1 space-y-4 px-4 pb-6">
        {pendientes.length > 0 && (
          <button
            type="button"
            onClick={() => ir({ p: 'pendientes' })}
            className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-amber-300 p-4 text-left text-lg font-bold text-amber-950"
          >
            <Icono n="alerta" />
            {pendientes.length === 1 ? 'Hay 1 venta sin registrar' : `Hay ${pendientes.length} ventas sin registrar`}
          </button>
        )}

        <button
          type="button"
          onClick={() => ir({ p: 'elegir' })}
          className="flex min-h-44 w-full flex-col items-center justify-center gap-2 rounded-3xl bg-celeste text-navy shadow-lift transition active:scale-[0.98]"
        >
          <Icono n="mas" size={64} />
          <span className="font-display text-5xl font-extrabold uppercase">Nueva venta</span>
          {carrito.length > 0 && <span className="text-lg font-bold">Tenés una venta empezada</span>}
        </button>

        <div className="grid grid-cols-2 gap-3">
          {secundarios.map((b) => (
            <button
              key={b.p}
              type="button"
              onClick={() => ir({ p: b.p })}
              className="flex min-h-28 flex-col items-start justify-between gap-2 rounded-2xl bg-white p-4 text-left text-lg font-bold leading-tight text-navy shadow-soft min-[380px]:text-xl active:scale-[0.98]"
            >
              <Icono n={b.i} size={32} />
              {b.t}
            </button>
          ))}
        </div>

        <section aria-label="Resumen del día" className="rounded-2xl bg-white p-4 shadow-soft">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-xl font-bold">Hoy</h2>
            <span
              className={cn(
                'rounded-full px-3 py-1 text-base font-bold',
                abierta ? 'bg-green-100 text-green-900' : 'bg-navy/10 text-navy',
              )}
            >
              {abierta ? 'Caja abierta' : 'Caja cerrada'}
            </span>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ['Vendiste', String(estado.hoy.unidades)],
              ['Comisiones', pesos(estado.hoy.comisiones)],
              ['Ganás hoy', pesos(estado.hoy.remuneracion)],
            ].map(([t, v]) => (
              <div key={t} className="flex flex-col-reverse">
                <dt className="text-base text-[#101820]/70">{t}</dt>
                <dd className="text-2xl font-bold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="mx-auto max-w-xl">
          {abierta ? (
            <Boton tono="blanco" onClick={() => ir({ p: 'cerrar' })}>
              <Icono n="caja" /> Cerrar caja
            </Boton>
          ) : (
            <Boton onClick={() => ir({ p: 'abrir' })}>
              <Icono n="caja" /> Abrir caja
            </Boton>
          )}
        </div>
      </footer>
    </div>
  );
}
