'use client';

import { useEffect, useState } from 'react';
import type { PromoVigente } from '@/lib/promo';
import type { FiltroComercial } from '@/lib/types';
import { cn } from '@/lib/utils';

/* ---------------------------------------------------------------- datos */

export interface Talle {
  id: string;
  talle: string | null;
  quedan: number;
}
export interface Producto {
  id: string;
  nombre: string;
  precio: number;
  filtro: FiltroComercial;
  calidad: string;
  promo: boolean;
  comision: boolean;
  foto: string | null;
  talles: Talle[];
}
export interface Resumen {
  total_vendido: number;
  descuentos: number;
  ventas: number;
  unidades: number;
  efectivo_ventas: number;
  transferencias: number;
  pendientes: number;
  pendientes_total: number;
  efectivo_esperado: number;
  otros_movimientos: number;
  prendas_comision: number;
  comisiones: number;
  sueldo: number;
  remuneracion: number;
}
export interface Cierre extends Resumen {
  efectivo_contado: number;
  diferencia: number;
  diferencias_stock: number;
  apertura: number;
}
export interface Estado {
  nombre: string;
  jornada: { id: string; opened_at: string; opening_cash: number } | null;
  resumen: Resumen | null;
  hoy: { unidades: number; comisiones: number; remuneracion: number };
  sueldo_diario: number;
  comision: number;
  comision_pendiente: string[];
  reserva_horas: number;
  transferencia: { alias: string | null; titular: string | null };
  comercial: {
    promo: PromoVigente;
    categories: {
      key: string;
      label: string;
      price: number;
      promo: boolean;
      filtro: FiltroComercial;
      calidad: string;
    }[];
  };
}
export interface Venta {
  id: string;
  numero: string;
  fecha: string;
  subtotal: number;
  descuento: number;
  total: number;
  medio: 'cash' | 'transfer';
  pago: string;
  recibido: number | null;
  vuelto: number | null;
  reserva_hasta: string | null;
  stock: string;
  anulada: boolean;
  motivo: string | null;
  vendedora: string | null;
  comision: number;
  solicitud: string | null;
  items: {
    nombre: string;
    talle: string | null;
    cantidad: number;
    precio: number;
    descuento: number;
    subtotal: number;
  }[];
  repetida?: boolean;
}
export interface Linea {
  id: string;
  producto: string;
  nombre: string;
  talle: string | null;
  precio: number;
  promo: boolean;
  foto: string | null;
  quedan: number;
  cantidad: number;
}

/* --------------------------------------------------------------- servidor */

export class ErrorCaja extends Error {
  constructor(public codigo: string) {
    super(codigo);
  }
  /** No hubo respuesta: no se sabe si llegó. */
  get sinRespuesta() {
    return this.codigo === 'SIN_CONEXION';
  }
}

export async function pedir<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api/vendedor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fn, args }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ErrorCaja('SIN_CONEXION');
  }
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new ErrorCaja('SIN_SESION');
  if (json?.error && json.error !== 'ERROR') throw new ErrorCaja(json.error);
  // Un error raro del servidor no dice si la venta quedó: se trata como sin respuesta.
  if (!res.ok || !json) throw new ErrorCaja(res.status >= 500 ? 'SIN_CONEXION' : 'ERROR');
  return json.data as T;
}

const MENSAJES: Record<string, string> = {
  SIN_CONEXION: 'No hay conexión. Revisá internet y probá de nuevo.',
  SIN_SESION: 'Se cerró tu sesión. Volvé a entrar.',
  NO_AUTORIZADO: 'Tu usuario no tiene permiso para esto. Avisale a Manuel.',
  CAJA_CERRADA: 'La caja está cerrada. Abrila para seguir.',
  IMPORTE_INVALIDO: 'Revisá el importe.',
  PRECIO_CAMBIO: 'Se actualizó un precio o la promoción. Revisá el total y cobrá de nuevo.',
  NO_DISPONIBLE: 'Uno de los productos ya no está a la venta. Sacalo y seguí.',
  FALTA_EFECTIVO: 'Lo que recibiste no alcanza para el total.',
  FALTA_MOTIVO: 'Contá brevemente qué pasó.',
  NO_EXISTE: 'No encontramos esa venta.',
};

export function mensaje(e: unknown): string {
  const c = e instanceof ErrorCaja ? e.codigo : 'ERROR';
  if (c.startsWith('SIN_STOCK')) {
    const n = c.split(':')[1]?.trim();
    return n ? `No queda stock de ${n}.` : 'No queda stock de este talle.';
  }
  return MENSAJES[c] ?? 'Algo no salió bien. Probá de nuevo; si sigue, avisale a Manuel.';
}

/* --------------------------------------------------------------- teléfono */

export function leer<T>(clave: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(`caja:${clave}`) || 'null') as T | null;
  } catch {
    return null;
  }
}
export function guardar(clave: string, valor: unknown) {
  try {
    if (valor == null) localStorage.removeItem(`caja:${clave}`);
    else localStorage.setItem(`caja:${clave}`, JSON.stringify(valor));
  } catch {
    /* sin espacio: la app sigue, solo que no recuerda */
  }
}

export function useConexion(): boolean {
  const [ok, setOk] = useState(true);
  useEffect(() => {
    const ver = () => setOk(navigator.onLine);
    ver();
    addEventListener('online', ver);
    addEventListener('offline', ver);
    return () => {
      removeEventListener('online', ver);
      removeEventListener('offline', ver);
    };
  }, []);
  return ok;
}

export const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`;
export const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
export const dia = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
export const sinTalle = (t: string | null) => !t || /^(-|[uú]nic[oa]|sin talle|t\.?u\.?)$/i.test(t.trim());
export const nombreConTalle = (n: string, t: string | null) => (sinTalle(t) ? n : `${n} · Talle ${t}`);

/** Texto del comprobante para mandar por WhatsApp. */
export function comprobante(v: Venta): string {
  const lineas = v.items.map(
    (i) =>
      `${i.cantidad} x ${nombreConTalle(i.nombre, i.talle)}: ${pesos(i.precio * i.cantidad)}` +
      (i.descuento > 0 ? ` (promo -${pesos(i.descuento)})` : ''),
  );
  return [
    '*CASACA DE CANCHA*',
    `Comprobante de compra ${v.numero}`,
    new Date(v.fecha).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }),
    '',
    ...lineas,
    '',
    ...(v.descuento > 0 ? [`Precio sin promo: ${pesos(v.subtotal)}`, `Descuento: -${pesos(v.descuento)}`] : []),
    `*Total: ${pesos(v.total)}*`,
    `Pago: ${v.medio === 'cash' ? 'efectivo' : 'transferencia'}${v.pago === 'paid' ? '' : ' (por confirmar)'}`,
    '',
    'Comprobante interno, no válido como factura.',
    '¡Gracias por tu compra!',
  ].join('\n');
}

export async function compartir(v: Venta) {
  const text = comprobante(v);
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

/* --------------------------------------------------------------- piezas */

export function Boton({
  tono = 'azul',
  className,
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tono?: 'azul' | 'celeste' | 'blanco' | 'verde' | 'rojo';
}) {
  return (
    <button
      type="button"
      {...p}
      className={cn(
        'flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl px-5 text-xl font-bold transition active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100',
        tono === 'azul' && 'bg-navy text-cream',
        tono === 'celeste' && 'bg-celeste text-navy',
        tono === 'blanco' && 'border-2 border-navy/20 bg-white text-navy',
        tono === 'verde' && 'bg-green-700 text-white',
        tono === 'rojo' && 'border-2 border-red-700 bg-white text-red-700',
        className,
      )}
    />
  );
}

const TRAZOS: Record<string, string> = {
  mas: 'M12 5v14M5 12h14',
  volver: 'M15 5l-7 7 7 7',
  stock: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10',
  precio: 'M3 12V4a1 1 0 011-1h8l9 9-9 9-9-9zM8 8h.01',
  ventas: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6',
  plata: 'M3 6h18v12H3zM12 9a3 3 0 100 6 3 3 0 000-6zM6 9h.01M18 15h.01',
  ayuda: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 115 0c0 1.7-2.5 2-2.5 4M12 17h.01',
  caja: 'M4 10V7a2 2 0 012-2h12a2 2 0 012 2v3M3 10h18v10H3zM10 15h4',
  banco: 'M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4',
  ok: 'M5 13l5 5L20 7',
  alerta: 'M12 3l10 18H2L12 3zM12 10v5M12 18h.01',
  reloj: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 3',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  compartir: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8',
  carro: 'M3 4h3l2.5 11h10L21 7H7M9 20h.01M18 20h.01',
  buscar: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  borrar: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
};

export function Icono({ n, size = 28 }: { n: keyof typeof TRAZOS | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={TRAZOS[n]} />
    </svg>
  );
}

export function Pantalla({
  titulo,
  volver,
  children,
  pie,
}: {
  titulo: string;
  volver?: () => void;
  children: React.ReactNode;
  pie?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-cream text-[#101820]">
      <header className="sticky top-0 z-20 bg-navy pt-[env(safe-area-inset-top)] text-cream">
        <div className="mx-auto flex h-16 max-w-xl items-center gap-1 px-2">
          {volver ? (
            <button type="button" onClick={volver} aria-label="Volver" className="grid h-14 w-14 place-items-center rounded-full active:bg-white/10">
              <Icono n="volver" size={30} />
            </button>
          ) : (
            <span className="w-3" />
          )}
          <h1 className="text-2xl font-bold">{titulo}</h1>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5">{children}</main>
      {pie && (
        <footer className="sticky bottom-0 z-20 border-t border-navy/10 bg-cream px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
          <div className="mx-auto max-w-xl space-y-2.5">{pie}</div>
        </footer>
      )}
    </div>
  );
}

export function Aviso({ tono = 'info', children }: { tono?: 'info' | 'mal' | 'bien' | 'ojo'; children: React.ReactNode }) {
  return (
    <div
      role={tono === 'mal' ? 'alert' : 'status'}
      className={cn(
        'rounded-2xl p-4 text-lg font-semibold leading-snug',
        tono === 'info' && 'bg-celeste/30 text-navy',
        tono === 'mal' && 'bg-red-100 text-red-900',
        tono === 'bien' && 'bg-green-100 text-green-900',
        tono === 'ojo' && 'bg-amber-100 text-amber-950',
      )}
    >
      {children}
    </div>
  );
}

export function Fila({ t, v, fuerte }: { t: string; v: string; fuerte?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-2 text-lg', fuerte && 'text-2xl font-bold')}>
      <span className={fuerte ? '' : 'text-[#101820]/70'}>{t}</span>
      <span className="text-right font-bold tabular-nums">{v}</span>
    </div>
  );
}

/** Importe grande con teclado numérico y puntos de mil. */
export function Importe({
  valor,
  onChange,
  label,
  autoFocus,
}: {
  valor: number | null;
  onChange: (n: number | null) => void;
  label: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xl font-bold">{label}</span>
      <span className="flex items-center rounded-2xl border-2 border-navy/25 bg-white px-4 focus-within:border-navy">
        <span className="text-4xl font-bold text-navy/50">$</span>
        <input
          autoFocus={autoFocus}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          aria-label={label}
          value={valor == null ? '' : valor.toLocaleString('es-AR')}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '').slice(0, 9);
            onChange(d === '' ? null : Number(d));
          }}
          placeholder="0"
          className="h-20 w-full min-w-0 bg-transparent px-2 text-4xl font-bold tabular-nums outline-none"
        />
      </span>
    </label>
  );
}

export function Foto({ src, className }: { src: string | null; className?: string }) {
  return (
    <span className={cn('block overflow-hidden bg-white', className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-full w-full object-contain" />
      ) : (
        <span className="grid h-full place-items-center text-sm text-navy/40">Sin foto</span>
      )}
    </span>
  );
}
