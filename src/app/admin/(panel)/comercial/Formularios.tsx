'use client';

import { useActionState } from 'react';
import { guardarCategoria, guardarPromo, guardarReglas } from './actions';

type Result = { ok?: boolean; error?: string };

function Pie({ state, pending }: { state: Result; pending: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <button type="submit" disabled={pending} className="btn-primary !py-2">
        {pending ? 'Guardando…' : 'Guardar'}
      </button>
      {state.ok && !pending && <span className="text-sm font-semibold text-green-700">Guardado</span>}
      {state.error && <span role="alert" className="text-sm font-semibold text-red-700">{state.error}</span>}
    </div>
  );
}

function Campo({ label, name, valor, type = 'number', ayuda, ...p }: {
  label: string; name: string; valor: string | number | null; type?: string; ayuda?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input name={name} type={type} defaultValue={valor ?? ''} className="input mt-1" {...p} />
      {ayuda && <span className="mt-1 block text-xs font-normal text-navy/60">{ayuda}</span>}
    </label>
  );
}

export function Categoria({ c }: { c: any }) {
  const [state, action, pending] = useActionState(guardarCategoria, {} as Result);
  return (
    <form action={action} key={c.updated_at} className="grid items-end gap-3 border-t border-navy/10 py-4 md:grid-cols-[2fr_1fr_1.2fr_1fr_auto]">
      <input type="hidden" name="key" value={c.key} />
      <Campo label="Nombre" name="label" type="text" valor={c.label} required maxLength={60} />
      <Campo label="Precio" name="price" valor={Number(c.price)} min={1} step={1} required />
      <label className="block text-sm font-medium">
        Comisión
        <select name="comision" defaultValue={!c.commission_confirmed ? 'pendiente' : c.commission_eligible ? 'si' : 'no'} className="input mt-1">
          <option value="si">Paga comisión</option>
          <option value="no">No paga</option>
          <option value="pendiente">Sin definir (no paga)</option>
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="promo" defaultChecked={c.promo_eligible} className="h-5 w-5" /> Entra en la promo
      </label>
      <Pie state={state} pending={pending} />
    </form>
  );
}

const soloDia = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }) : '';

export function Promo({ c }: { c: any }) {
  const [state, action, pending] = useActionState(guardarPromo, {} as Result);
  return (
    <form action={action} key={c.updated_at} className="space-y-4">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" name="promo_active" defaultChecked={c.promo_active} className="h-5 w-5" /> Promo activa
      </label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Campo label="Descuento en cada prenda" name="promo_amount" valor={Number(c.promo_amount)} min={0} step={1} />
        <Campo label="Desde cuántas prendas" name="promo_min_qty" valor={c.promo_min_qty} min={1} step={1} />
        <Campo label="Empieza (opcional)" name="desde" type="date" valor={soloDia(c.promo_starts_at)} />
        <Campo label="Termina (opcional)" name="hasta" type="date" valor={soloDia(c.promo_ends_at)} />
      </div>
      <Pie state={state} pending={pending} />
    </form>
  );
}

export function Reglas({ c }: { c: any }) {
  const [state, action, pending] = useActionState(guardarReglas, {} as Result);
  return (
    <form action={action} key={c.updated_at} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Sueldo por día, parte Casaca" name="salary_casaca" valor={Number(c.salary_casaca)} min={0} step={1} ayuda="Corre desde la próxima caja que se abra." />
        <Campo label="Sueldo por día, parte Agave Trip" name="salary_agave" valor={Number(c.salary_agave)} min={0} step={1} ayuda="No se cuenta como costo de Casaca." />
        <Campo label="Comisión por prenda" name="commission_amount" valor={Number(c.commission_amount)} min={0} step={1} />
        <Campo label="Horas que se reserva una transferencia" name="transfer_hold_hours" valor={c.transfer_hold_hours} min={1} max={168} step={1} />
        <Campo label="Recargo por Mercado Pago (%)" name="mp_surcharge_pct" valor={Number(c.mp_surcharge_pct)} min={0} max={30} step={0.1} ayuda="En 0 se cobra igual que por transferencia." />
      </div>
      <Pie state={state} pending={pending} />
    </form>
  );
}
