'use client';

import { useActionState, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { anularVenta, confirmarTransferencia, contarCaja, liquidar, moverCaja, resolverSolicitud } from './actions';

type Result = { ok?: boolean; error?: string };

function useAccion() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const correr = (f: () => Promise<Result>) =>
    start(async () => {
      const r = await f();
      setError(r.error ?? null);
      router.refresh();
    });
  return { pending, error, correr };
}

const Error = ({ e }: { e: string | null | undefined }) =>
  e ? <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{e}</p> : null;

export function Transferencia({ id, total }: { id: string; total: string }) {
  const { pending, error, correr } = useAccion();
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          className="btn-primary !py-2"
          onClick={() =>
            confirm(`¿Ya viste ${total} acreditados en tu cuenta?`) && correr(() => confirmarTransferencia(id))
          }
        >
          {pending ? 'Un momento…' : 'Entró la plata'}
        </button>
        <button
          type="button"
          disabled={pending}
          className="btn-outline !py-2"
          onClick={() =>
            confirm('¿Cancelar esta venta? Las prendas vuelven a la venta.') &&
            correr(() => anularVenta(id, 'La transferencia no se acreditó'))
          }
        >
          No entró, cancelar
        </button>
      </div>
      <Error e={error} />
    </div>
  );
}

export function Solicitud({ id }: { id: string }) {
  const { pending, error, correr } = useAccion();
  return (
    <div>
      <div className="flex gap-2">
        <button type="button" disabled={pending} className="btn-primary !py-2" onClick={() => correr(() => resolverSolicitud(id, true))}>
          Autorizar
        </button>
        <button type="button" disabled={pending} className="btn-outline !py-2" onClick={() => correr(() => resolverSolicitud(id, false))}>
          Rechazar
        </button>
      </div>
      <Error e={error} />
    </div>
  );
}

export function Anular({ id }: { id: string }) {
  const { pending, error, correr } = useAccion();
  return (
    <span>
      <button
        type="button"
        disabled={pending}
        className="text-xs font-semibold text-red-700 hover:underline"
        onClick={() => {
          const motivo = prompt('¿Por qué se anula? Se devuelven el stock, el ingreso y la comisión.');
          if (motivo) correr(() => anularVenta(id, motivo));
        }}
      >
        {pending ? '…' : 'Anular'}
      </button>
      <Error e={error} />
    </span>
  );
}

/** La caja se cerró sola a las 23:30 y falta decir cuánta plata había. */
export function Contar({ id }: { id: string }) {
  const { pending, error, correr } = useAccion();
  return (
    <span>
      <button
        type="button"
        disabled={pending}
        className="font-semibold text-amber-800 underline"
        onClick={() => {
          const texto = prompt('¿Cuánto efectivo había en la caja? Se carga una sola vez.');
          if (texto == null) return;
          const limpio = texto.replace(/[$.\s]/g, '');
          if (!/^\d+$/.test(limpio)) return alert('Escribí solo el importe, por ejemplo 150.000.');
          correr(() => contarCaja(id, Number(limpio)));
        }}
      >
        {pending ? '…' : 'Sin contar: cargar'}
      </button>
      <Error e={error} />
    </span>
  );
}

export function Liquidar({ seller, total }: { seller: string; total: string }) {
  const { pending, error, correr } = useAccion();
  const [medio, setMedio] = useState('Efectivo');
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Cómo se pagó" value={medio} onChange={(e) => setMedio(e.target.value)} className="input !w-40 !py-2">
          <option>Efectivo</option>
          <option>Transferencia</option>
        </select>
        <button
          type="button"
          disabled={pending}
          className="btn-primary !py-2"
          onClick={() => confirm(`¿Registrar que ya pagaste ${total}?`) && correr(() => liquidar(seller, medio))}
        >
          Registrar pago de {total}
        </button>
      </div>
      <Error e={error} />
    </div>
  );
}

export function Movimiento({ jornada }: { jornada: string }) {
  const [state, action, pending] = useActionState(moverCaja, {} as Result);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="jornada" value={jornada} />
      <label className="text-sm font-medium">
        Tipo
        <select name="tipo" className="input !w-36 !py-2">
          <option value="retiro">Retiro</option>
          <option value="ingreso">Ingreso</option>
          <option value="gasto">Gasto</option>
          <option value="correccion">Corrección</option>
        </select>
      </label>
      <label className="text-sm font-medium">
        Importe
        <input name="monto" type="number" step="1" required className="input !w-32 !py-2" />
      </label>
      <label className="min-w-48 flex-1 text-sm font-medium">
        Motivo
        <input name="motivo" required minLength={3} maxLength={200} className="input !py-2" />
      </label>
      <button type="submit" disabled={pending} className="btn-primary !py-2">
        Registrar
      </button>
      <div className="w-full">
        <Error e={state.error} />
        {state.ok && <p className="text-sm font-semibold text-green-700">Registrado.</p>}
      </div>
    </form>
  );
}
