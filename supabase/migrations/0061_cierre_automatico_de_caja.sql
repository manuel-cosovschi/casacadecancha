-- La jornada es de 18 a 23. Si a las 23:30 (hora argentina) la caja sigue abierta, se cierra sola.
-- Nadie contó la plata, así que NO se inventa un importe: queda "sin contar" hasta que el dueño lo carga.

/** Cierra las cajas abiertas desde antes del último 23:30. Repetirla no hace nada. */
create function public._cerrar_olvidadas(p_ahora timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare
  tz constant text := 'America/Argentina/Buenos_Aires';
  v_corte timestamptz := (date_trunc('day', p_ahora at time zone tz) + interval '23 hours 30 minutes') at time zone tz;
  j public.caja_jornadas; r jsonb; n int := 0;
begin
  if v_corte > p_ahora then v_corte := v_corte - interval '1 day'; end if;
  for j in select * from caja_jornadas where status = 'abierta' and opened_at < v_corte for update loop
    r := _resumen_jornada(j.id) || jsonb_build_object('apertura', j.opening_cash, 'cierre_automatico', true);
    update caja_jornadas set status = 'cerrada', closed_at = p_ahora, expected_cash = (r->>'efectivo_esperado')::numeric,
      notes = 'Se cerró sola a las 23:30, sin contar el efectivo.', summary = r where id = j.id;
    perform _avisar('cierra-' || j.id, 'La caja se cerró sola', 'Nadie la cerró antes de las 23:30. Vendió '
      || _pesos((r->>'total_vendido')::numeric) || ' y tendría que haber ' || _pesos((r->>'efectivo_esperado')::numeric)
      || ' en efectivo. Falta contarlo.');
    n := n + 1;
  end loop;
  return n;
end $$;

/** El efectivo de una caja que se cerró sola. Se carga una vez y queda registrado quién lo cargó. */
create function public.admin_contar_caja(p_jornada uuid, p_contado numeric) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); j public.caja_jornadas; v_dif numeric;
begin
  if p_contado is null or p_contado < 0 or p_contado > 100000000 then raise exception 'IMPORTE_INVALIDO'; end if;
  select * into j from caja_jornadas where id = p_jornada for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  if j.status <> 'cerrada' or j.counted_cash is not null then raise exception 'CAJA_CERRADA'; end if;
  v_dif := p_contado - j.expected_cash;
  update caja_jornadas set counted_cash = p_contado, cash_difference = v_dif,
    summary = summary || jsonb_build_object('efectivo_contado', p_contado, 'diferencia', v_dif) where id = j.id;
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'contar_caja', 'caja_jornada', p_jornada::text, jsonb_build_object('contado', p_contado, 'diferencia', v_dif));
end $$;

revoke all on function public._cerrar_olvidadas(timestamptz) from public, anon, authenticated;
revoke all on function public.admin_contar_caja(uuid, numeric) from public, anon, authenticated;
grant execute on function public.admin_contar_caja(uuid, numeric) to authenticated;

-- 23:30 en Argentina son las 02:30 UTC. Los repasos siguientes son por si la base estaba ocupada.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('cerrar-caja-olvidada', '30,40,50 2 * * *', 'select public._cerrar_olvidadas()');
  end if;
end $$;
