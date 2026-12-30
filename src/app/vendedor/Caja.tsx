'use client';

import { useState } from 'react';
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
  mensaje,
  pedir,
  pesos,
  sinTalle,
  type Cierre,
  type Estado,
} from './base';

export function AbrirCaja({ caja }: { caja: Caja }) {
  const [efectivo, setEfectivo] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function abrir() {
    if (enviando || efectivo == null) return;
    setEnviando(true);
    try {
      caja.setEstado(await pedir<Estado>('abrir', { p_efectivo: efectivo }));
      caja.inicio();
    } catch (e) {
      setError(mensaje(e));
      setEnviando(false);
    }
  }

  return (
    <Pantalla
      titulo="Abrir caja"
      volver={caja.inicio}
      pie={
        <Boton className="min-h-20 text-2xl" disabled={enviando || efectivo == null} onClick={abrir}>
          {enviando ? 'Abriendo…' : 'Abrir caja'}
        </Boton>
      }
    >
      <Importe label="¿Con cuánto efectivo empezás?" valor={efectivo} onChange={setEfectivo} />
      <Boton tono="blanco" className="mt-3" onClick={() => setEfectivo(0)}>
        Empiezo sin efectivo
      </Boton>
      {error && (
        <div className="mt-4">
          <Aviso tono="mal">{error}</Aviso>
        </div>
      )}
    </Pantalla>
  );
}

export function CerrarCaja({ caja }: { caja: Caja }) {
  const { estado, catalogo, pendientes } = caja;
  const [paso, setPaso] = useState<1 | 2 | 3 | 4>(1);
  const [contado, setContado] = useState<number | null>(null);
  const [recuento, setRecuento] = useState<Record<string, number>>({});
  const [contando, setContando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [cierre, setCierre] = useState<Cierre | null>(null);
  const r = estado.resumen;

  if (cierre) {
    return (
      <Pantalla titulo="Caja cerrada" pie={<Boton onClick={caja.inicio}>Listo</Boton>}>
        <div className="mb-4">
          <Aviso tono="bien">Cerraste la caja. Ya le mandamos el resumen a Manuel.</Aviso>
        </div>
        <Resumen r={cierre} contado={cierre.efectivo_contado} esperado={cierre.efectivo_esperado} />
      </Pantalla>
    );
  }
  if (!estado.jornada || !r) {
    return (
      <Pantalla titulo="Cerrar caja" volver={caja.inicio}>
        <p className="text-xl font-semibold">La caja ya está cerrada.</p>
      </Pantalla>
    );
  }
  if (pendientes.length > 0) {
    return (
      <Pantalla titulo="Cerrar caja" volver={caja.volver}>
        <div className="space-y-4">
          <Aviso tono="ojo">Todavía hay ventas sin registrar. Resolvelas antes de cerrar.</Aviso>
          <Boton onClick={() => caja.ir({ p: 'pendientes' })}>Ver las ventas</Boton>
        </div>
      </Pantalla>
    );
  }
  if (contando) {
    return <Recuento catalogo={catalogo} recuento={recuento} setRecuento={setRecuento} listo={() => setContando(false)} />;
  }

  const dif = (contado ?? 0) - r.efectivo_esperado;

  async function cerrar() {
    if (enviando || contado == null) return;
    setEnviando(true);
    setError(null);
    try {
      const c = await pedir<Cierre>('cerrar', {
        p_contado: contado,
        p_recuento: Object.entries(recuento).map(([id, n]) => ({ id, contado: n })),
      });
      setCierre(c);
      caja.recargar();
    } catch (e) {
      setError(mensaje(e));
      caja.recargar();
    }
    setEnviando(false);
  }

  const boton = {
    1: <Boton onClick={() => setPaso(2)}>Ya lo conté</Boton>,
    2: (
      <Boton
        disabled={contado == null}
        onClick={() => {
          caja.recargar();
          setPaso(3);
        }}
      >
        Seguir
      </Boton>
    ),
    3: <Boton onClick={() => setPaso(4)}>Está bien, seguir</Boton>,
    4: (
      <Boton className="min-h-20 text-2xl" disabled={enviando} onClick={cerrar}>
        {enviando ? 'Cerrando…' : 'Confirmar cierre'}
      </Boton>
    ),
  }[paso];

  return (
    <Pantalla
      titulo="Cerrar caja"
      volver={enviando ? undefined : paso === 1 ? caja.volver : () => setPaso((paso - 1) as 1 | 2 | 3)}
      pie={boton}
    >
      <p className="mb-2 text-lg font-bold text-[#101820]/70">Paso {paso} de 4</p>
      {paso === 1 && (
        <div className="text-center">
          <div className="my-8 flex justify-center text-navy">
            <Icono n="plata" size={110} />
          </div>
          <p className="text-3xl font-bold leading-tight">Contá todo el efectivo que tenés en la caja.</p>
          <p className="mt-3 text-xl">También la plata con la que empezaste.</p>
        </div>
      )}
      {paso === 2 && <Importe autoFocus label="¿Cuánto efectivo contaste?" valor={contado} onChange={setContado} />}
      {paso === 3 && (
        <>
          <Diferencia dif={dif} antes />
          <Resumen r={r} contado={contado ?? 0} esperado={r.efectivo_esperado} />
          <Boton tono="blanco" className="mt-4" onClick={() => setPaso(2)}>
            Contar de nuevo
          </Boton>
        </>
      )}
      {paso === 4 && (
        <>
          <p className="mb-4 text-3xl font-bold leading-tight">¿Cerramos la caja?</p>
          <Diferencia dif={dif} antes />
          <p className="mb-5 text-xl">Después de cerrar no se puede cambiar nada de esta jornada.</p>
          <Boton tono="blanco" onClick={() => setContando(true)}>
            <Icono n="stock" />
            {Object.keys(recuento).length ? 'Stock contado. Revisar' : 'Contar el stock'}
          </Boton>
          <p className="mt-2 text-lg text-[#101820]/70">Contar el stock es opcional.</p>
          {error && (
            <div className="mt-4">
              <Aviso tono="mal">{error}</Aviso>
            </div>
          )}
        </>
      )}
    </Pantalla>
  );
}

function Diferencia({ dif, antes }: { dif: number; antes?: boolean }) {
  return (
    <div className="mb-4">
      {dif === 0 ? (
        <Aviso tono="bien">El efectivo coincide justo.</Aviso>
      ) : (
        <Aviso tono="ojo">
          Hay {pesos(Math.abs(dif))} {dif < 0 ? 'menos' : 'más'} de lo esperado.
          {antes && ' Revisá el efectivo antes de confirmar.'}
        </Aviso>
      )}
    </div>
  );
}

function Resumen({ r, contado, esperado }: { r: Cierre | NonNullable<Estado['resumen']>; contado: number; esperado: number }) {
  const dif = contado - esperado;
  return (
    <div className="divide-y divide-navy/10 rounded-2xl bg-white px-4 py-1 shadow-soft">
      <Fila t="Total vendido" v={pesos(r.total_vendido)} />
      <Fila t="Productos vendidos" v={String(r.unidades)} />
      <Fila t="Efectivo esperado" v={pesos(esperado)} />
      <Fila t="Efectivo contado" v={pesos(contado)} />
      <Fila t="Diferencia" v={dif === 0 ? 'Ninguna' : `${dif < 0 ? '-' : '+'}${pesos(Math.abs(dif))}`} />
      <Fila t="Transferencias confirmadas" v={pesos(r.transferencias)} />
      <Fila
        t="Transferencias por confirmar"
        v={r.pendientes ? `${r.pendientes} (${pesos(r.pendientes_total)})` : 'Ninguna'}
      />
      <Fila t="Comisiones" v={pesos(r.comisiones)} />
      <Fila t="Ganaste hoy" v={pesos(r.remuneracion)} fuerte />
    </div>
  );
}

/** De a un producto por vez y sin mostrar lo esperado, para que se cuente de verdad. */
function Recuento({
  catalogo,
  recuento,
  setRecuento,
  listo,
}: {
  catalogo: Caja['catalogo'];
  recuento: Record<string, number>;
  setRecuento: (r: Record<string, number>) => void;
  listo: () => void;
}) {
  const [i, setI] = useState(0);
  const lista = catalogo.flatMap((p) => p.talles.filter((t) => t.quedan > 0).map((t) => ({ ...t, nombre: p.nombre, foto: p.foto })));
  const v = lista[i];
  if (!v) {
    return (
      <Pantalla titulo="Contar stock" pie={<Boton onClick={listo}>Volver al cierre</Boton>}>
        <Aviso tono="bien">Terminaste de contar.</Aviso>
      </Pantalla>
    );
  }
  const elegir = (n: number) => {
    setRecuento({ ...recuento, [v.id]: n });
    setI(i + 1);
  };
  const ultimo = Math.max(5, v.quedan + 2);
  return (
    <Pantalla
      titulo="Contar stock"
      volver={() => (i === 0 ? listo() : setI(i - 1))}
      pie={
        <Boton tono="blanco" onClick={listo}>
          Terminar de contar
        </Boton>
      }
    >
      <p className="mb-2 text-lg font-bold text-[#101820]/70">
        {i + 1} de {lista.length}
      </p>
      <div className="mb-4 flex items-center gap-4">
        <Foto src={v.foto} className="h-28 w-28 shrink-0 rounded-xl" />
        <div>
          <p className="text-xl font-bold leading-tight">{v.nombre}</p>
          {!sinTalle(v.talle) && <p className="text-2xl font-bold">Talle {v.talle}</p>}
        </div>
      </div>
      <p className="mb-3 text-xl font-bold">¿Cuántas hay?</p>
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: ultimo + 1 }, (_, n) => (
          <button
            key={n}
            type="button"
            onClick={() => elegir(n)}
            className={cn(
              'min-h-20 rounded-2xl text-3xl font-bold active:scale-[0.98]',
              recuento[v.id] === n ? 'bg-navy text-cream' : 'bg-white text-navy shadow-soft',
            )}
          >
            {n}
          </button>
        ))}
      </div>
    </Pantalla>
  );
}
