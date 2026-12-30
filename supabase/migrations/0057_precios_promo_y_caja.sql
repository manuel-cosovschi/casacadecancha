-- Precios centralizados, promo única, caja presencial, comisiones y sueldo.
--
-- Tres ideas sostienen todo esto:
--
--  1. El precio vive en `commercial_categories` y en ningún otro lado. Un trigger
--     lo copia a `products.price`, que es lo que ya leían la tienda, el panel y
--     Goat, así que cambiarlo en un lugar lo cambia en todos.
--  2. La cuenta de un carrito la hace `cotizar()`. La usan la web y la caja: no
--     hay dos versiones de la promo que puedan dar distinto.
--  3. El stock se mueve en `_stock_a()`, con la fila bloqueada. Una venta web y
--     una presencial de la última unidad compiten por el mismo candado y gana
--     una sola.

-- ---------------------------------------------------------------------------
-- 1. Configuración comercial
-- ---------------------------------------------------------------------------
create table public.commercial_categories (
  key text primary key,
  label text not null,
  price numeric(12,2) not null check (price > 0),
  promo_eligible boolean not null default true,
  commission_eligible boolean not null default true,
  -- false = el dueño todavía no definió si paga comisión. Mientras tanto no paga.
  commission_confirmed boolean not null default true,
  filtro text not null check (filtro in ('jugador','icon','ninos','pantalones','pelotas')),
  calidad text not null default 'Importada',
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.commercial_categories
  (key, label, price, promo_eligible, commission_eligible, commission_confirmed, filtro, calidad, sort_order) values
  ('argentina_2006',    'Argentina 2006 nacional',       45000, true,  true,  true,  'jugador',    'Nacional',  1),
  ('kit_infantil',      'Kits infantiles importados',    55000, true,  true,  true,  'ninos',      'Importada', 2),
  ('icon',              'Camisetas ICON importadas',     60000, true,  true,  true,  'icon',       'Importada', 3),
  ('jugador',           'Jugador importadas y retro',    65000, true,  true,  true,  'jugador',    'Importada', 4),
  ('jugador_boca_river','Boca y River jugador adulto',   70000, true,  true,  true,  'jugador',    'Importada', 5),
  ('pantalon_2006',     'Pantalón Argentina 2006',       65000, true,  false, false, 'pantalones', 'Importado', 6),
  ('pelota_mundial',    'Pelota réplica del Mundial',    35000, false, false, false, 'pelotas',    'Réplica',   7);

create table public.commercial_config (
  id boolean primary key default true check (id),
  promo_active boolean not null default true,
  promo_amount numeric(12,2) not null default 5000 check (promo_amount >= 0),
  promo_min_qty int not null default 2 check (promo_min_qty >= 1),
  promo_starts_at timestamptz,
  promo_ends_at timestamptz,
  -- Cuánto cobra por día y quién pone cada parte. A Casaca se le imputa solo la suya.
  salary_casaca numeric(12,2) not null default 17500 check (salary_casaca >= 0),
  salary_agave numeric(12,2) not null default 17500 check (salary_agave >= 0),
  commission_amount numeric(12,2) not null default 1200 check (commission_amount >= 0),
  transfer_hold_hours int not null default 24 check (transfer_hold_hours between 1 and 168),
  mp_surcharge_pct numeric(5,2) not null default 0 check (mp_surcharge_pct between 0 and 30),
  low_stock_alert int not null default 0 check (low_stock_alert >= 0),
  updated_at timestamptz not null default now()
);
insert into public.commercial_config default values;

alter table public.products
  add column commercial_category text references public.commercial_categories(key),
  -- null = lo que diga la categoría.
  add column promo_override boolean,
  -- Calculada por el trigger: es la que leen la tienda y la caja.
  add column promo_eligible boolean not null default false;
create index products_commercial_category_idx on public.products(commercial_category);

create function public._producto_comercial() returns trigger
language plpgsql set search_path = public as $$
declare c public.commercial_categories;
begin
  if new.commercial_category is null then
    new.promo_eligible := false;
    return new;
  end if;
  select * into c from commercial_categories where key = new.commercial_category;
  new.price := c.price;
  new.compare_at_price := null;
  new.promo_eligible := coalesce(new.promo_override, c.promo_eligible);
  return new;
end $$;
create trigger trg_producto_comercial before insert or update on public.products
  for each row execute function public._producto_comercial();

create function public._categoria_comercial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger trg_categoria_comercial_ts before update on public.commercial_categories
  for each row execute function public._categoria_comercial();

create function public._categoria_a_productos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Tocar la fila alcanza: el trigger de `products` relee precio y promo.
  update products set updated_at = now() where commercial_category = new.key;
  return null;
end $$;
create trigger trg_categoria_a_productos after update on public.commercial_categories
  for each row execute function public._categoria_a_productos();

-- Un precio por talle se saltearía el precio central sin que nadie lo note.
create function public._variante_comercial() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.variant_price is not null and exists (
    select 1 from products p where p.id = new.product_id and p.commercial_category is not null
  ) then new.variant_price := null; end if;
  return new;
end $$;
create trigger trg_variante_comercial before insert or update on public.product_variants
  for each row execute function public._variante_comercial();

-- ---------------------------------------------------------------------------
-- 2. Tablas de la caja
-- ---------------------------------------------------------------------------
create table public.caja_jornadas (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  opened_at timestamptz not null default now(),
  opening_cash numeric(12,2) not null check (opening_cash >= 0),
  status text not null default 'abierta' check (status in ('abierta','cerrada')),
  salary_casaca numeric(12,2) not null default 0,
  salary_agave numeric(12,2) not null default 0,
  closed_at timestamptz,
  expected_cash numeric(12,2),
  counted_cash numeric(12,2),
  cash_difference numeric(12,2),
  notes text,
  summary jsonb
);
create unique index caja_una_abierta on public.caja_jornadas(seller_id) where status = 'abierta';

create table public.caja_movimientos (
  id uuid primary key default gen_random_uuid(),
  jornada_id uuid not null references public.caja_jornadas(id),
  kind text not null check (kind in ('apertura','venta','retiro','ingreso','gasto','correccion','anulacion')),
  amount numeric(12,2) not null, -- con signo: lo que entra suma, lo que sale resta
  order_id uuid references public.orders(id),
  reason text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index caja_movimientos_jornada_idx on public.caja_movimientos(jornada_id);

create table public.liquidaciones (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  salary_casaca numeric(12,2) not null default 0,
  salary_agave numeric(12,2) not null default 0,
  commissions numeric(12,2) not null default 0,
  jornadas int not null default 0,
  method text,
  notes text,
  paid_by uuid references public.profiles(id),
  paid_at timestamptz not null default now()
);
alter table public.caja_jornadas add column liquidacion_id uuid references public.liquidaciones(id);

create table public.comisiones (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  jornada_id uuid references public.caja_jornadas(id),
  order_id uuid not null references public.orders(id),
  kind text not null check (kind in ('venta','anulacion')),
  units int not null,
  amount numeric(12,2) not null,
  liquidacion_id uuid references public.liquidaciones(id),
  created_at timestamptz not null default now(),
  -- Una venta paga comisión una vez y se revierte una vez, pase lo que pase.
  unique (order_id, kind)
);
create index comisiones_seller_idx on public.comisiones(seller_id, liquidacion_id);

create table public.caja_solicitudes (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  jornada_id uuid references public.caja_jornadas(id),
  order_id uuid references public.orders(id),
  kind text not null check (kind in ('anulacion','correccion','retiro','gasto')),
  detail text not null,
  amount numeric(12,2),
  status text not null default 'pendiente' check (status in ('pendiente','aprobada','rechazada')),
  response text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index solicitud_anulacion_unica on public.caja_solicitudes(order_id)
  where kind = 'anulacion' and status = 'pendiente';

create table public.stock_recuentos (
  id uuid primary key default gen_random_uuid(),
  jornada_id uuid not null references public.caja_jornadas(id),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  expected int not null,
  counted int not null check (counted >= 0),
  created_at timestamptz not null default now(),
  unique (jornada_id, variant_id)
);

create table public.avisos (
  id uuid primary key default gen_random_uuid(),
  key text not null unique, -- lo que evita el aviso repetido
  title text not null,
  body text not null,
  url text not null default '/admin/caja',
  created_at timestamptz not null default now(),
  pushed_at timestamptz
);

alter table public.orders
  add column seller_id uuid references public.profiles(id),
  add column jornada_id uuid references public.caja_jornadas(id),
  add column idempotency_key text unique,
  add column cash_received numeric(12,2),
  add column paid_at timestamptz,
  add column reserved_until timestamptz,
  add column stock_state text not null default 'reserved'
    check (stock_state in ('reserved','committed','released','returned')),
  add column voided_at timestamptz,
  add column void_reason text;
create index orders_jornada_idx on public.orders(jornada_id) where jornada_id is not null;
create index orders_reserva_idx on public.orders(reserved_until)
  where stock_state = 'reserved' and reserved_until is not null;
-- Los pedidos que ya existían: lo pagado y no cancelado ya salió del depósito;
-- el resto no tiene nada reservado (verificado: stock_reserved = 0 en todo).
update public.orders set stock_state =
  case when payment_status = 'paid' and order_status <> 'cancelled' then 'committed' else 'released' end;
update public.orders set paid_at = created_at where payment_status = 'paid';

alter table public.order_items
  add column commission_units int not null default 0,
  add column commission_amount numeric(12,2) not null default 0;

alter table public.product_variants
  add constraint stock_fisico_no_negativo check (stock_physical >= 0) not valid,
  add constraint stock_reservado_no_negativo check (stock_reserved >= 0) not valid;

-- ---------------------------------------------------------------------------
-- 3. Quién puede qué
-- ---------------------------------------------------------------------------
create function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role in ('owner','admin'));
$$;

/** El id de quien vende, o corta. El dueño también puede usar la caja. */
create function public._vendedor() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from profiles
   where id = auth.uid() and active and role in ('seller','owner','admin');
  if v is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  return v;
end $$;

create function public._dueno() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  return auth.uid();
end $$;

do $$
declare t text;
begin
  foreach t in array array['commercial_categories','commercial_config','caja_jornadas','caja_movimientos',
    'liquidaciones','comisiones','caja_solicitudes','stock_recuentos','avisos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    -- Solo lectura y solo dueño. Escribir se escribe por las funciones, que auditan.
    execute format('create policy owner_read on public.%I for select to authenticated using (public.is_owner())', t);
  end loop;
end $$;

grant select (commercial_category, promo_eligible) on public.products to anon;

-- ---------------------------------------------------------------------------
-- 4. Promo y cotización
-- ---------------------------------------------------------------------------
create function public._promo_vigente() returns boolean
language sql stable security definer set search_path = public as $$
  select promo_active and promo_amount > 0
     and (promo_starts_at is null or now() >= promo_starts_at)
     and (promo_ends_at is null or now() <= promo_ends_at)
    from commercial_config;
$$;

/** Lo comercial que es público. Ni sueldos ni comisiones. */
create function public.comercial_publico() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'promo', jsonb_build_object(
      'active', _promo_vigente(), 'amount', c.promo_amount, 'min_qty', c.promo_min_qty,
      'ends_at', c.promo_ends_at),
    'mp_surcharge_pct', c.mp_surcharge_pct,
    'categories', (select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'price', price,
        'promo', promo_eligible, 'filtro', filtro, 'calidad', calidad) order by sort_order)
      from commercial_categories))
  from commercial_config c;
$$;

/**
 * Cuánto sale un carrito. Única cuenta de precio y promo de todo el sistema.
 * Entra [{variant_id, quantity}] y lo demás se ignora: ningún precio que mande
 * el navegador llega a usarse.
 */
create function public._cotizar(p_items jsonb) returns table (
  variant_id uuid, product_id uuid, product_name text, size text, quantity int,
  unit_price numeric, unit_discount numeric, unit_cost numeric,
  commission_units int, preorder boolean
) language plpgsql stable security definer set search_path = public as $$
declare
  cfg commercial_config;
  v_promo boolean;
  v_elegibles int;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'CARRITO_VACIO';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'CARRITO_INVALIDO'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i
     where coalesce((i->>'quantity')::int, 0) not between 1 and 50) then
    raise exception 'CARRITO_INVALIDO';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) i
      left join product_variants v on v.id = (i->>'variant_id')::uuid and v.active
      left join products pr on pr.id = v.product_id and pr.active
     where pr.id is null or pr.commercial_category is null or not (pr.price > 0)
  ) then raise exception 'NO_DISPONIBLE'; end if;

  select * into cfg from commercial_config;
  v_promo := _promo_vigente();
  select coalesce(sum((i->>'quantity')::int), 0) into v_elegibles
    from jsonb_array_elements(p_items) i
    join product_variants v on v.id = (i->>'variant_id')::uuid
    join products pr on pr.id = v.product_id
   where pr.promo_eligible;
  v_promo := v_promo and v_elegibles >= cfg.promo_min_qty;

  return query
  select v.id, pr.id, pr.name, v.size, x.q, pr.price,
         case when v_promo and pr.promo_eligible then least(cfg.promo_amount, pr.price) else 0 end,
         coalesce(v.variant_cost, pr.unit_cost, 0) + coalesce(pr.packaging_cost, 0),
         case when cc.commission_eligible and cc.commission_confirmed then x.q else 0 end,
         pr.preorder
    from (select (i->>'variant_id')::uuid vid, sum((i->>'quantity')::int)::int q
            from jsonb_array_elements(p_items) i group by 1) x
    join product_variants v on v.id = x.vid
    join products pr on pr.id = v.product_id
    join commercial_categories cc on cc.key = pr.commercial_category
   order by v.id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Avisos al dueño
-- ---------------------------------------------------------------------------
create function public._avisar(p_key text, p_title text, p_body text, p_url text default '/admin/caja')
returns void language sql security definer set search_path = public as $$
  insert into avisos(key, title, body, url) values (p_key, p_title, p_body, p_url)
  on conflict (key) do nothing;
$$;

/** Entrega los avisos sin mandar y los marca en el mismo paso: nadie los manda dos veces. */
create function public.tomar_avisos(p_secret text) returns table (title text, body text, url text, key text)
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is null or p_secret is distinct from (select secret from push_config where id = 1) then return; end if;
  return query
  update avisos a set pushed_at = now()
   where a.id in (select b.id from avisos b where b.pushed_at is null
                   and b.created_at > now() - interval '1 day' for update skip locked)
  returning a.title, a.body, a.url, a.key;
end $$;

create function public._pesos(n numeric) returns text
language sql immutable set search_path = public as $$
  select '$' || replace(to_char(round(n), 'FM999,999,999,990'), ',', '.');
$$;

-- ---------------------------------------------------------------------------
-- 6. Stock
-- ---------------------------------------------------------------------------
/**
 * Lleva el stock de un pedido a otro estado. Idempotente: si ya está ahí, nada.
 * Bloquea primero el pedido y después las variantes siempre en el mismo orden,
 * para que dos ventas a la vez no se traben entre sí.
 */
create function public._stock_a(p_order uuid, p_a text, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_de text; v_num text; it record; v public.product_variants; v_nombre text; v_libre boolean;
begin
  select stock_state, order_number into v_de, v_num from orders where id = p_order for update;
  if v_de = p_a then return; end if;
  if v_de = 'returned' and p_a = 'released' then return; end if;

  for it in select oi.variant_id, sum(oi.quantity)::int q from order_items oi
             where oi.order_id = p_order and oi.variant_id is not null group by 1 order by 1 loop
    -- `no key`: los ítems recién insertados ya tienen tomado un candado de clave sobre
    -- la variante, y con `for update` a secas dos ventas a la vez se trababan entre sí.
    select * into v from product_variants where id = it.variant_id for no key update;
    if not found then continue; end if;
    select name, allow_backorder into v_nombre, v_libre from products where id = v.product_id;

    if p_a = 'committed' then
      if v_de = 'reserved' then
        if v.stock_physical < it.q and not v_libre then raise exception 'SIN_STOCK:%', v_nombre; end if;
        update product_variants set stock_physical = greatest(0, stock_physical - it.q),
               stock_reserved = greatest(0, stock_reserved - it.q) where id = v.id;
      else
        if v.stock_physical - v.stock_reserved - v.encargo_reserved < it.q and not v_libre then
          raise exception 'SIN_STOCK:%', v_nombre; end if;
        update product_variants set stock_physical = greatest(0, stock_physical - it.q) where id = v.id;
      end if;
      if v.stock_physical - it.q <= 0 then
        perform _avisar('agotado-' || v.id || '-' || p_order, 'Se agotó un producto',
          v_nombre || coalesce(' talle ' || v.size, '') || ' se quedó sin unidades.', '/admin/stock');
      end if;
    elsif p_a = 'reserved' then
      if v.stock_physical - v.stock_reserved - v.encargo_reserved < it.q and not v_libre then
        raise exception 'SIN_STOCK:%', v_nombre; end if;
      update product_variants set stock_reserved = stock_reserved + it.q where id = v.id;
    elsif p_a = 'released' and v_de = 'reserved' then
      update product_variants set stock_reserved = greatest(0, stock_reserved - it.q) where id = v.id;
    elsif p_a in ('returned','released') and v_de = 'committed' then
      update product_variants set stock_physical = stock_physical + it.q where id = v.id;
    end if;

    insert into inventory_movements(variant_id, type, quantity, reason, related_order_id)
    values (it.variant_id,
      case p_a when 'committed' then 'venta' when 'reserved' then 'reserva'
               else case when v_de = 'committed' then 'devolucion' else 'liberacion' end end,
      it.q, p_motivo || ' ' || v_num, p_order);
  end loop;
  update orders set stock_state = case when p_a = 'released' and v_de = 'committed' then 'returned' else p_a end
   where id = p_order;
end $$;

/** Suelta lo reservado por transferencias que nunca se confirmaron a tiempo. */
create function public._liberar_vencidas() returns void
language plpgsql security definer set search_path = public as $$
declare o record;
begin
  for o in select id, order_number from orders
            where stock_state = 'reserved' and reserved_until < now()
              -- `payment_review` no vence: el cliente ya mandó el comprobante.
              and payment_status in ('pending_payment','rejected','cancelled')
            for update skip locked loop
    perform _stock_a(o.id, 'released', 'Reserva vencida');
    perform _avisar('vencida-' || o.id, 'Venció una reserva',
      'El pago de ' || o.order_number || ' no se confirmó a tiempo y las prendas volvieron a la venta.');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Pago, rechazo y anulación (web y caja)
-- ---------------------------------------------------------------------------
create function public._cobrar_pedido(p_order uuid, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders; v_unid int; v_com numeric;
begin
  select * into o from orders where id = p_order for update;
  if o.payment_status = 'paid' then return; end if;
  if o.payment_status in ('refunded') or o.voided_at is not null then raise exception 'VENTA_ANULADA'; end if;
  perform _stock_a(p_order, 'committed', 'Venta');
  update orders set payment_status = 'paid', paid_at = now(), reserved_until = null,
         order_status = case when o.jornada_id is not null then 'delivered'::order_status
                             when o.order_status in ('new','cancelled') then 'preparing'::order_status else o.order_status end
   where id = p_order;
  update payments set status = 'paid', payment_reference = coalesce(p_ref, payment_reference) where order_id = p_order;

  if o.seller_id is not null then
    select sum(commission_units), sum(commission_amount) into v_unid, v_com from order_items where order_id = p_order;
    if v_unid > 0 then
      insert into comisiones(seller_id, jornada_id, order_id, kind, units, amount)
      values (o.seller_id, o.jornada_id, p_order, 'venta', v_unid, v_com) on conflict do nothing;
    end if;
  end if;
end $$;

create function public._anular_pedido(p_order uuid, p_motivo text, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders; v_jornada uuid;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  if o.voided_at is not null then return; end if;

  perform _stock_a(p_order, case when o.stock_state = 'committed' then 'returned' else 'released' end, 'Anulación');

  -- La plata sale de la caja que esté abierta. Si ya cerró, la devolución no
  -- toca esa jornada: queda anotada en el registro y no se reescribe el cierre.
  if o.payment_status = 'paid' and o.payment_method = 'cash' and o.seller_id is not null then
    select id into v_jornada from caja_jornadas where seller_id = o.seller_id and status = 'abierta' for update;
    if v_jornada is not null then
      insert into caja_movimientos(jornada_id, kind, amount, order_id, reason, created_by)
      values (v_jornada, 'anulacion', -o.total, p_order, p_motivo, p_actor);
    end if;
  end if;

  insert into comisiones(seller_id, jornada_id, order_id, kind, units, amount)
  select seller_id, coalesce(v_jornada, jornada_id), order_id, 'anulacion', -units, -amount
    from comisiones where order_id = p_order and kind = 'venta'
  on conflict do nothing;

  update orders set voided_at = now(), void_reason = p_motivo, order_status = 'cancelled', reserved_until = null,
         payment_status = case when o.payment_status = 'paid' then 'refunded'::payment_status else 'cancelled'::payment_status end
   where id = p_order;
  update payments set status = case when o.payment_status = 'paid' then 'refunded'::payment_status else 'cancelled'::payment_status end
   where order_id = p_order;
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (p_actor, 'anular_venta', 'order', p_order::text,
    jsonb_build_object('motivo', p_motivo, 'total', o.total, 'efectivo_devuelto_de_caja', v_jornada is not null));
end $$;

-- ---------------------------------------------------------------------------
-- 8. Pedido de la web
-- ---------------------------------------------------------------------------
create or replace function public.storefront_create_order(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  c jsonb := p->'customer'; o jsonb := p->'order';
  v_customer uuid; v_order uuid; v_num text;
  v_sub numeric; v_desc numeric; v_cost numeric; v_saldo numeric; v_envio numeric; v_total numeric; v_mp numeric := 0;
  v_metodo payment_method := (o->>'payment_method')::payment_method;
begin
  if v_metodo not in ('transfer','mercadopago','cash') then raise exception 'CARRITO_INVALIDO'; end if;
  perform _liberar_vencidas();

  -- Precio, promo y total salen de la base. Del navegador solo se toma qué y cuánto.
  select sum(q.unit_price * q.quantity), sum(q.unit_discount * q.quantity), sum(q.unit_cost * q.quantity),
         sum(case when q.preorder then (q.unit_price - round(q.unit_price / 2)) * q.quantity else 0 end)
    into v_sub, v_desc, v_cost, v_saldo from _cotizar(p->'items') q;
  v_envio := greatest(0, coalesce((o->>'shipping_cost')::numeric, 0));
  v_total := greatest(0, v_sub - v_desc - v_saldo + v_envio);
  if v_metodo = 'mercadopago' then
    select round(v_total * mp_surcharge_pct / 100) into v_mp from commercial_config;
    v_total := v_total + v_mp;
  end if;
  -- Si el precio cambió mientras compraba, no se le cobra otra cosa: se le avisa.
  if (p->>'expected_total') is not null and abs((p->>'expected_total')::numeric - v_total) > 1 then
    raise exception 'PRECIO_CAMBIO';
  end if;

  insert into customers (first_name, last_name, phone, email, dni, province, city, postal_code, address,
    source, utm_source, utm_medium, utm_campaign)
  values (c->>'first_name', c->>'last_name', c->>'phone', c->>'email', c->>'dni', c->>'province', c->>'city',
    c->>'postal_code', c->>'address', 'web', c->>'utm_source', c->>'utm_medium', c->>'utm_campaign')
  returning id into v_customer;

  insert into orders (customer_id, subtotal, discount, shipping_cost, total, estimated_cost, payment_method,
    payment_status, order_status, shipping_method, channel, customer_name, customer_phone, customer_email, dni,
    province, city, address, postal_code, notes, utm_source, utm_medium, utm_campaign, utm_content, utm_term,
    fbclid, referrer, landing_page, device, stock_state, reserved_until)
  values (v_customer, v_sub, v_desc, v_envio, v_total, v_cost, v_metodo, 'pending_payment', 'new',
    o->>'shipping_method', 'web', o->>'customer_name', o->>'customer_phone', o->>'customer_email',
    nullif(trim(coalesce(c->>'dni', '')), ''), o->>'province', o->>'city', o->>'address', o->>'postal_code',
    o->>'notes', o->>'utm_source', o->>'utm_medium', o->>'utm_campaign', o->>'utm_content', o->>'utm_term',
    o->>'fbclid', o->>'referrer', o->>'landing_page', o->>'device', 'released',
    -- El retiro se coordina por WhatsApp y no vence solo.
    case when v_metodo <> 'cash' then now() + make_interval(hours => (select transfer_hold_hours from commercial_config)) end)
  returning id, order_number into v_order, v_num;

  insert into order_items (order_id, product_id, variant_id, product_name, size, quantity, unit_price, unit_cost, discount, subtotal)
  select v_order, q.product_id, q.variant_id, q.product_name, q.size, q.quantity, q.unit_price, q.unit_cost,
         q.unit_discount * q.quantity, (q.unit_price - q.unit_discount) * q.quantity from _cotizar(p->'items') q;

  insert into payments (order_id, method, amount, status) values (v_order, v_metodo, v_total, 'pending_payment');
  perform _stock_a(v_order, 'reserved', 'Reserva por pedido');
  return v_num;
end $$;

create or replace function public.mp_confirm_payment(p_order_number text, p_payment_id text, p_status text, p_secret text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders; v_new payment_status;
begin
  if p_secret is null or p_secret is distinct from (select secret from push_config where id = 1) then return; end if;
  select * into o from orders where order_number = p_order_number for update;
  if not found then return; end if;
  v_new := case p_status when 'approved' then 'paid' when 'pending' then 'payment_review'
    when 'in_process' then 'payment_review' when 'rejected' then 'rejected' when 'cancelled' then 'cancelled'
    when 'refunded' then 'refunded' else 'payment_review' end::payment_status;
  update payments set external_payment_id = p_payment_id where order_id = o.id;
  -- Un aviso viejo o repetido no le saca el "pagado" a un pedido cobrado.
  if o.payment_status = 'paid' and v_new <> 'refunded' then return; end if;
  if v_new = 'paid' then
    begin
      perform _cobrar_pedido(o.id, null);
    exception when others then
      -- La plata ya entró: el pago se asienta igual y el dueño se entera.
      update orders set payment_status = 'paid', paid_at = now(),
        internal_notes = concat_ws(E'\n', internal_notes, 'ATENCIÓN: pago acreditado pero sin stock para entregar.')
       where id = o.id;
      update payments set status = 'paid' where order_id = o.id;
      perform _avisar('pago-sin-stock-' || o.id, 'Pago acreditado sin stock',
        o.order_number || ' se pagó por Mercado Pago pero ya no hay unidades. Hay que resolverlo con el cliente.',
        '/admin/pedidos/' || o.order_number);
    end;
  else
    update orders set payment_status = v_new where id = o.id;
    update payments set status = v_new where order_id = o.id;
  end if;
end $$;

/** Cambios de estado desde el panel de pedidos, con el stock en la misma transacción. */
create function public.admin_estado_pago(p_order uuid, p_status payment_status, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not is_staff_writer() then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  if o.jornada_id is not null and not is_owner() then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if p_status = 'paid' then
    perform _cobrar_pedido(p_order, p_ref);
    return;
  end if;
  -- Una venta de caja ya cobrada solo se deshace anulándola, que devuelve todo.
  if o.jornada_id is not null and o.payment_status = 'paid' and p_status in ('pending_payment','payment_review') then
    raise exception 'VENTA_COBRADA';
  end if;
  if p_status in ('refunded','cancelled','rejected') then
    if o.jornada_id is not null then
      perform _anular_pedido(p_order, coalesce(nullif(p_ref, ''), 'Desde el panel de pedidos'), auth.uid());
      return;
    end if;
    -- Un reembolso no trae de vuelta la prenda: si volvió, se cancela el pedido.
    if p_status <> 'refunded' and o.stock_state = 'reserved' then perform _stock_a(p_order, 'released', 'Pago ' || p_status); end if;
  end if;
  update orders set payment_status = p_status where id = p_order;
  update payments set status = p_status, payment_reference = coalesce(nullif(p_ref, ''), payment_reference) where order_id = p_order;
end $$;

create function public.admin_estado_pedido(p_order uuid, p_status order_status) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not is_staff_writer() then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  if p_status = 'cancelled' then
    if o.jornada_id is not null then
      if not is_owner() then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
      perform _anular_pedido(p_order, 'Cancelada desde el panel de pedidos', auth.uid());
      return;
    end if;
    perform _stock_a(p_order, case when o.stock_state = 'committed' then 'returned' else 'released' end, 'Cancelación');
  end if;
  update orders set order_status = p_status where id = p_order;
end $$;

-- ---------------------------------------------------------------------------
-- 9. La vendedora
-- ---------------------------------------------------------------------------
create function public._resumen_jornada(p_jornada uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with j as (select * from caja_jornadas where id = p_jornada),
  o as (select * from orders where jornada_id = p_jornada),
  pagas as (select * from o where payment_status = 'paid'),
  pend as (select * from o where payment_status in ('pending_payment','payment_review')),
  com as (select coalesce(sum(units),0) u, coalesce(sum(amount),0) a from comisiones where jornada_id = p_jornada)
  select jsonb_build_object(
    'total_vendido', coalesce((select sum(total) from pagas),0),
    'descuentos', coalesce((select sum(discount) from pagas),0),
    'ventas', (select count(*) from pagas),
    'unidades', coalesce((select sum(i.quantity) from order_items i join pagas on pagas.id = i.order_id),0),
    'efectivo_ventas', coalesce((select sum(total) from pagas where payment_method = 'cash'),0),
    'transferencias', coalesce((select sum(total) from pagas where payment_method = 'transfer'),0),
    'pendientes', (select count(*) from pend),
    'pendientes_total', coalesce((select sum(total) from pend),0),
    'efectivo_esperado', coalesce((select sum(amount) from caja_movimientos where jornada_id = p_jornada),0),
    'otros_movimientos', coalesce((select sum(amount) from caja_movimientos where jornada_id = p_jornada
        and kind not in ('apertura','venta')),0),
    'prendas_comision', com.u, 'comisiones', com.a,
    'sueldo', j.salary_casaca + j.salary_agave,
    'remuneracion', j.salary_casaca + j.salary_agave + com.a)
  from j, com;
$$;

create function public.vendedor_estado() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v uuid := _vendedor(); j public.caja_jornadas; r jsonb; cfg commercial_config; t jsonb;
begin
  select * into cfg from commercial_config;
  select * into j from caja_jornadas where seller_id = v and status = 'abierta';
  select value_json into t from store_settings where key = 'payments_transfer';
  return jsonb_build_object(
    'nombre', (select coalesce(nullif(name,''), username, 'Vendedora') from profiles where id = v),
    'jornada', case when j.id is null then null else jsonb_build_object('id', j.id, 'opened_at', j.opened_at, 'opening_cash', j.opening_cash) end,
    'resumen', case when j.id is null then null else _resumen_jornada(j.id) end,
    -- Lo del día entero, aunque ya haya cerrado la caja.
    'hoy', (select jsonb_build_object('unidades', coalesce(sum((x.r->>'unidades')::int),0),
        'comisiones', coalesce(sum((x.r->>'comisiones')::numeric),0), 'remuneracion', coalesce(sum((x.r->>'remuneracion')::numeric),0))
      from (select _resumen_jornada(id) r from caja_jornadas where seller_id = v and (status = 'abierta'
        or (opened_at at time zone 'America/Argentina/Buenos_Aires')::date = (now() at time zone 'America/Argentina/Buenos_Aires')::date)) x),
    'sueldo_diario', cfg.salary_casaca + cfg.salary_agave,
    'comision', cfg.commission_amount,
    'comision_pendiente', (select coalesce(jsonb_agg(label order by sort_order),'[]') from commercial_categories where not commission_confirmed),
    'reserva_horas', cfg.transfer_hold_hours,
    'transferencia', jsonb_build_object('alias', t->>'alias', 'titular', t->>'holder'),
    'comercial', comercial_publico());
end $$;

create function public.vendedor_catalogo() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _vendedor();
  perform _liberar_vencidas();
  return coalesce((
    select jsonb_agg(x.p order by x.agotado, x.orden, x.nombre) from (
      select pr.name nombre, cc.sort_order orden,
        coalesce(sum(greatest(0, v.stock_physical - v.stock_reserved - v.encargo_reserved)),0) = 0 agotado,
        jsonb_build_object('id', pr.id, 'nombre', pr.name, 'precio', pr.price, 'filtro', cc.filtro,
          'calidad', cc.calidad, 'promo', pr.promo_eligible,
          'comision', cc.commission_eligible and cc.commission_confirmed,
          'foto', (select url from product_images im where im.product_id = pr.id order by is_primary desc, sort_order limit 1),
          'talles', coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'talle', v.size,
              'quedan', greatest(0, v.stock_physical - v.stock_reserved - v.encargo_reserved)) order by v.sort_order, v.size)
              filter (where v.id is not null), '[]')) p
      from products pr
      join commercial_categories cc on cc.key = pr.commercial_category
      left join product_variants v on v.product_id = pr.id and v.active
      where pr.active group by pr.id, cc.key) x), '[]');
end $$;

create function public.vendedor_abrir(p_efectivo numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v uuid := _vendedor(); cfg commercial_config; v_ya boolean; v_id uuid;
begin
  if p_efectivo is null or p_efectivo < 0 or p_efectivo > 100000000 then raise exception 'IMPORTE_INVALIDO'; end if;
  perform 1 from profiles where id = v for update; -- dos toques seguidos abren una sola
  if exists (select 1 from caja_jornadas where seller_id = v and status = 'abierta') then return vendedor_estado(); end if;
  select * into cfg from commercial_config;
  -- El sueldo es por día: si reabre el mismo día, no se paga dos veces.
  v_ya := exists (select 1 from caja_jornadas where seller_id = v and salary_casaca + salary_agave > 0
    and (opened_at at time zone 'America/Argentina/Buenos_Aires')::date = (now() at time zone 'America/Argentina/Buenos_Aires')::date);
  insert into caja_jornadas(seller_id, opening_cash, salary_casaca, salary_agave)
  values (v, p_efectivo, case when v_ya then 0 else cfg.salary_casaca end, case when v_ya then 0 else cfg.salary_agave end)
  returning id into v_id;
  insert into caja_movimientos(jornada_id, kind, amount, reason, created_by) values (v_id, 'apertura', p_efectivo, 'Efectivo inicial', v);
  perform _avisar('abre-' || v_id, 'Se abrió la caja',
    (select coalesce(nullif(name,''), username, 'La vendedora') from profiles where id = v) || ' abrió con ' || _pesos(p_efectivo) || '.');
  return vendedor_estado();
end $$;

create function public._venta_json(p_order uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', o.id, 'numero', o.order_number, 'fecha', o.created_at, 'subtotal', o.subtotal,
    'descuento', o.discount, 'total', o.total, 'medio', o.payment_method, 'pago', o.payment_status,
    'recibido', o.cash_received, 'vuelto', case when o.cash_received is not null then o.cash_received - o.total end,
    'reserva_hasta', o.reserved_until, 'stock', o.stock_state, 'anulada', o.voided_at is not null, 'motivo', o.void_reason,
    'vendedora', (select coalesce(nullif(name,''), username) from profiles where id = o.seller_id),
    'comision', coalesce((select sum(amount) from comisiones where order_id = o.id),0),
    'solicitud', (select status from caja_solicitudes where order_id = o.id and kind = 'anulacion' order by created_at desc limit 1),
    'items', (select jsonb_agg(jsonb_build_object('nombre', i.product_name, 'talle', i.size, 'cantidad', i.quantity,
        'precio', i.unit_price, 'descuento', i.discount, 'subtotal', i.subtotal) order by i.product_name, i.size)
      from order_items i where i.order_id = o.id))
  from orders o where o.id = p_order;
$$;

create function public.vendedor_vender(p_items jsonb, p_medio text, p_clave text, p_total numeric, p_recibido numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _vendedor(); j public.caja_jornadas; cfg commercial_config;
  v_id uuid; v_num text; v_sub numeric; v_desc numeric; v_cost numeric; v_total numeric; v_unid int;
begin
  if p_medio not in ('cash','transfer') then raise exception 'MEDIO_INVALIDO'; end if;
  if length(coalesce(p_clave,'')) < 16 then raise exception 'CLAVE_INVALIDA'; end if;
  -- Doble toque o reintento con la misma clave: devuelve la venta que ya se hizo.
  perform pg_advisory_xact_lock(hashtextextended(p_clave, 0));
  select id into v_id from orders where idempotency_key = p_clave and seller_id = v;
  if found then return _venta_json(v_id) || '{"repetida": true}'; end if;

  select * into j from caja_jornadas where seller_id = v and status = 'abierta' for update;
  if not found then raise exception 'CAJA_CERRADA'; end if;
  perform _liberar_vencidas();
  select * into cfg from commercial_config;

  select sum(q.unit_price * q.quantity), sum(q.unit_discount * q.quantity), sum(q.unit_cost * q.quantity), sum(q.quantity)
    into v_sub, v_desc, v_cost, v_unid from _cotizar(p_items) q;
  v_total := v_sub - v_desc;
  if p_total is distinct from v_total then raise exception 'PRECIO_CAMBIO'; end if;
  if p_medio = 'cash' and coalesce(p_recibido, 0) < v_total then raise exception 'FALTA_EFECTIVO'; end if;

  insert into orders(subtotal, discount, shipping_cost, total, estimated_cost, payment_method, payment_status, order_status,
    shipping_method, channel, seller_id, jornada_id, idempotency_key, cash_received, stock_state, reserved_until)
  values (v_sub, v_desc, 0, v_total, v_cost, p_medio::payment_method, 'pending_payment', 'new', 'Entrega en mano', 'local',
    v, j.id, p_clave, case when p_medio = 'cash' then p_recibido end, 'released',
    case when p_medio = 'transfer' then now() + make_interval(hours => cfg.transfer_hold_hours) end)
  returning id, order_number into v_id, v_num;

  insert into order_items(order_id, product_id, variant_id, product_name, size, quantity, unit_price, unit_cost, discount, subtotal,
    commission_units, commission_amount)
  select v_id, q.product_id, q.variant_id, q.product_name, q.size, q.quantity, q.unit_price, q.unit_cost,
    q.unit_discount * q.quantity, (q.unit_price - q.unit_discount) * q.quantity,
    q.commission_units, q.commission_units * cfg.commission_amount from _cotizar(p_items) q;
  insert into payments(order_id, method, amount, status) values (v_id, p_medio::payment_method, v_total, 'pending_payment');

  if p_medio = 'cash' then
    perform _cobrar_pedido(v_id, null);
    insert into caja_movimientos(jornada_id, kind, amount, order_id, reason, created_by)
    values (j.id, 'venta', v_total, v_id, 'Venta ' || v_num, v);
    perform _avisar('venta-' || v_id, 'Venta en la caja: ' || _pesos(v_total),
      v_unid || case when v_unid = 1 then ' producto' else ' productos' end || ' en efectivo (' || v_num || ').', '/admin/pedidos/' || v_num);
  else
    perform _stock_a(v_id, 'reserved', 'Reserva por transferencia');
    perform _avisar('transf-' || v_id, 'Transferencia por confirmar: ' || _pesos(v_total),
      'Mirá si entró en la cuenta y confirmala. Venta ' || v_num || '.');
  end if;
  return _venta_json(v_id);
end $$;

create function public.vendedor_venta(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v uuid := _vendedor();
begin
  if not exists (select 1 from orders where id = p_id and seller_id = v) then raise exception 'NO_EXISTE'; end if;
  return _venta_json(p_id);
end $$;

create function public.vendedor_ventas() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v uuid := _vendedor();
begin
  return coalesce((select jsonb_agg(_venta_json(id) order by created_at desc)
    from (select id, created_at from orders where seller_id = v order by created_at desc limit 60) t), '[]');
end $$;

create function public.vendedor_ganancias() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v uuid := _vendedor(); hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  return jsonb_build_object(
    'comision', (select commission_amount from commercial_config),
    'hoy', (select jsonb_build_object('sueldo', coalesce(sum((r->>'sueldo')::numeric),0),
        'prendas', coalesce(sum((r->>'prendas_comision')::int),0), 'comisiones', coalesce(sum((r->>'comisiones')::numeric),0),
        'total', coalesce(sum((r->>'remuneracion')::numeric),0))
      from (select _resumen_jornada(id) r from caja_jornadas where seller_id = v
             and (opened_at at time zone 'America/Argentina/Buenos_Aires')::date = hoy) t),
    'jornadas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'fecha', opened_at, 'estado', status,
        'pagada', liquidacion_id is not null, 'sueldo', r->'sueldo', 'prendas', r->'prendas_comision',
        'comisiones', r->'comisiones', 'total', r->'remuneracion') order by opened_at desc)
      from (select *, _resumen_jornada(id) r from caja_jornadas where seller_id = v order by opened_at desc limit 60) t), '[]'),
    'por_cobrar', coalesce((select sum(salary_casaca + salary_agave) from caja_jornadas where seller_id = v and status = 'cerrada' and liquidacion_id is null),0)
      + coalesce((select sum(amount) from comisiones where seller_id = v and liquidacion_id is null),0),
    'pagos', coalesce((select jsonb_agg(jsonb_build_object('fecha', paid_at, 'total', salary_casaca + salary_agave + commissions,
        'jornadas', jornadas) order by paid_at desc) from liquidaciones where seller_id = v), '[]'));
end $$;

create function public.vendedor_solicitar(p_tipo text, p_detalle text, p_order uuid default null, p_monto numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare v uuid := _vendedor(); v_j uuid; v_id uuid; v_num text;
begin
  if p_tipo not in ('anulacion','correccion','retiro','gasto') or length(trim(coalesce(p_detalle,''))) < 3 then raise exception 'FALTA_MOTIVO'; end if;
  if length(p_detalle) > 500 then raise exception 'FALTA_MOTIVO'; end if;
  if p_tipo in ('retiro','gasto') and not coalesce(p_monto > 0, false) then raise exception 'IMPORTE_INVALIDO'; end if;
  if p_order is not null then
    select order_number into v_num from orders where id = p_order and seller_id = v and voided_at is null;
    if not found then raise exception 'NO_EXISTE'; end if;
  elsif p_tipo = 'anulacion' then raise exception 'NO_EXISTE'; end if;
  select id into v_j from caja_jornadas where seller_id = v and status = 'abierta';
  if p_tipo in ('retiro','gasto') and v_j is null then raise exception 'CAJA_CERRADA'; end if;
  insert into caja_solicitudes(seller_id, jornada_id, order_id, kind, detail, amount)
  values (v, v_j, p_order, p_tipo, trim(p_detalle), p_monto) on conflict do nothing returning id into v_id;
  if v_id is not null then
    perform _avisar('solicitud-' || v_id,
      case p_tipo when 'anulacion' then 'Piden anular ' || v_num when 'retiro' then 'Piden autorizar un retiro'
        when 'gasto' then 'Piden autorizar un gasto' else 'Piden una corrección' end,
      trim(p_detalle) || coalesce(' (' || _pesos(p_monto) || ')', ''));
  end if;
end $$;

/** Un error serio de la app llega al dueño, uno por hora como mucho. */
create function public.vendedor_error(p_detalle text) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _vendedor();
begin
  perform _avisar('error-' || v || '-' || to_char(now(), 'YYYYMMDDHH24'), 'La caja tuvo un problema',
    left(coalesce(p_detalle, 'Sin detalle'), 200));
end $$;

create function public.vendedor_cerrar(p_contado numeric, p_recuento jsonb default '[]', p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v uuid := _vendedor(); j public.caja_jornadas; r jsonb; v_dif numeric; v_stock int; v_quien text;
begin
  if p_contado is null or p_contado < 0 or p_contado > 100000000 then raise exception 'IMPORTE_INVALIDO'; end if;
  select * into j from caja_jornadas where seller_id = v and status = 'abierta' for update;
  if not found then raise exception 'CAJA_CERRADA'; end if;

  -- Lo esperado se lee acá y no viene de la pantalla: pudo venderse algo por la web recién.
  insert into stock_recuentos(jornada_id, variant_id, expected, counted)
  select j.id, pv.id, pv.stock_physical, (x->>'contado')::int
    from jsonb_array_elements(coalesce(p_recuento, '[]')) x join product_variants pv on pv.id = (x->>'id')::uuid
  on conflict (jornada_id, variant_id) do nothing;
  select count(*) into v_stock from stock_recuentos where jornada_id = j.id and counted <> expected;

  r := _resumen_jornada(j.id);
  v_dif := p_contado - (r->>'efectivo_esperado')::numeric;
  r := r || jsonb_build_object('efectivo_contado', p_contado, 'diferencia', v_dif, 'diferencias_stock', v_stock, 'apertura', j.opening_cash);
  update caja_jornadas set status = 'cerrada', closed_at = now(), expected_cash = (r->>'efectivo_esperado')::numeric,
    counted_cash = p_contado, cash_difference = v_dif, notes = nullif(trim(left(coalesce(p_nota,''),500)),''), summary = r where id = j.id;

  select coalesce(nullif(name,''), username, 'La vendedora') into v_quien from profiles where id = v;
  perform _avisar('cierra-' || j.id, 'Se cerró la caja', v_quien || ': ' || (r->>'unidades') || ' productos, '
    || _pesos((r->>'total_vendido')::numeric) || ' vendidos. Efectivo contado ' || _pesos(p_contado)
    || '. Transferencias por confirmar: ' || (r->>'pendientes') || '.');
  if v_dif <> 0 then
    perform _avisar('dif-' || j.id, 'Diferencia de efectivo', case when v_dif < 0 then 'Faltan ' else 'Sobran ' end || _pesos(abs(v_dif)) || ' en el cierre.');
  end if;
  if v_stock > 0 then
    perform _avisar('difstock-' || j.id, 'Diferencia de inventario', v_stock || ' productos no coinciden con el recuento.');
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- 10. El dueño
-- ---------------------------------------------------------------------------
create function public.admin_confirmar_transferencia(p_order uuid, p_ref text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); o public.orders;
begin
  select * into o from orders where id = p_order;
  if o.id is null or o.jornada_id is null or o.payment_method <> 'transfer' then raise exception 'NO_EXISTE'; end if;
  if o.payment_status = 'paid' then return; end if;
  perform _cobrar_pedido(p_order, nullif(trim(coalesce(p_ref,'')),''));
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'confirmar_transferencia', 'order', p_order::text, jsonb_build_object('total', o.total, 'referencia', p_ref));
  perform _avisar('pago-' || p_order, 'Pago confirmado: ' || _pesos(o.total), 'Venta ' || o.order_number || ' acreditada.', '/admin/pedidos/' || o.order_number);
end $$;

create function public.admin_anular_venta(p_order uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno();
begin
  if length(trim(coalesce(p_motivo,''))) < 3 then raise exception 'FALTA_MOTIVO'; end if;
  perform _anular_pedido(p_order, trim(p_motivo), v);
  update caja_solicitudes set status = 'aprobada', resolved_by = v, resolved_at = now()
   where order_id = p_order and kind = 'anulacion' and status = 'pendiente';
end $$;

create function public.admin_movimiento_caja(p_jornada uuid, p_tipo text, p_monto numeric, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); j public.caja_jornadas; v_monto numeric;
begin
  if p_tipo not in ('retiro','ingreso','gasto','correccion') then raise exception 'MEDIO_INVALIDO'; end if;
  if length(trim(coalesce(p_motivo,''))) < 3 then raise exception 'FALTA_MOTIVO'; end if;
  if coalesce(p_monto, 0) = 0 then raise exception 'IMPORTE_INVALIDO'; end if;
  select * into j from caja_jornadas where id = p_jornada for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  -- Una jornada cerrada no se toca. Lo que haga falta corregir va en la siguiente.
  if j.status <> 'abierta' then raise exception 'CAJA_CERRADA'; end if;
  v_monto := case p_tipo when 'correccion' then p_monto when 'ingreso' then abs(p_monto) else -abs(p_monto) end;
  insert into caja_movimientos(jornada_id, kind, amount, reason, created_by) values (p_jornada, p_tipo, v_monto, trim(p_motivo), v);
  if p_tipo = 'gasto' then
    insert into expenses(date, category, description, amount)
    values ((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'Caja presencial', trim(p_motivo), abs(p_monto));
  end if;
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'movimiento_caja', 'caja_jornada', p_jornada::text, jsonb_build_object('tipo', p_tipo, 'monto', v_monto, 'motivo', p_motivo));
end $$;

create function public.admin_resolver_solicitud(p_id uuid, p_aprobar boolean, p_respuesta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); s public.caja_solicitudes; v_j uuid;
begin
  select * into s from caja_solicitudes where id = p_id for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  if s.status <> 'pendiente' then return; end if;
  if p_aprobar then
    if s.kind = 'anulacion' then perform _anular_pedido(s.order_id, s.detail, v);
    elsif s.amount is not null and s.amount <> 0 then
      select id into v_j from caja_jornadas where seller_id = s.seller_id and status = 'abierta';
      if v_j is null then raise exception 'CAJA_CERRADA'; end if;
      perform admin_movimiento_caja(v_j, s.kind, s.amount, s.detail);
    end if;
  end if;
  update caja_solicitudes set status = case when p_aprobar then 'aprobada' else 'rechazada' end,
    response = nullif(trim(coalesce(p_respuesta,'')),''), resolved_by = v, resolved_at = now() where id = p_id;
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'resolver_solicitud', 'caja_solicitud', p_id::text, jsonb_build_object('aprobada', p_aprobar, 'tipo', s.kind));
end $$;

/** Paga todo lo cerrado y pendiente. Casaca asienta como gasto solo su parte. */
create function public.admin_liquidar(p_seller uuid, p_medio text, p_nota text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); v_id uuid; v_cas numeric; v_aga numeric; v_n int; v_com numeric; hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  perform 1 from profiles where id = p_seller for update;
  insert into liquidaciones(seller_id, method, notes, paid_by) values (p_seller, nullif(p_medio,''), nullif(trim(coalesce(p_nota,'')),''), v) returning id into v_id;
  with u as (update caja_jornadas set liquidacion_id = v_id where seller_id = p_seller and status = 'cerrada' and liquidacion_id is null returning *)
    select coalesce(sum(salary_casaca),0), coalesce(sum(salary_agave),0), count(*) into v_cas, v_aga, v_n from u;
  -- Las comisiones de la jornada que sigue abierta quedan para la próxima.
  with u as (update comisiones c set liquidacion_id = v_id where c.seller_id = p_seller and c.liquidacion_id is null
      and not exists (select 1 from caja_jornadas j where j.id = c.jornada_id and j.status = 'abierta') returning amount)
    select coalesce(sum(amount),0) into v_com from u;
  if v_n = 0 and v_com = 0 then raise exception 'NADA_PARA_LIQUIDAR'; end if;
  update liquidaciones set salary_casaca = v_cas, salary_agave = v_aga, commissions = v_com, jornadas = v_n where id = v_id;
  insert into expenses(date, category, description, amount) values
    (hoy, 'Sueldos y comisiones', 'Vendedora: sueldo parte Casaca (' || v_n || ' jornadas) y comisiones', v_cas + v_com);
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'liquidar_vendedora', 'liquidacion', v_id::text, jsonb_build_object('casaca', v_cas, 'agave', v_aga, 'comisiones', v_com));
  return v_id;
end $$;

create function public.admin_guardar_categoria(p_key text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); a public.commercial_categories;
begin
  select * into a from commercial_categories where key = p_key for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  if (p->>'price') is not null and not ((p->>'price')::numeric between 1 and 100000000) then raise exception 'IMPORTE_INVALIDO'; end if;
  update commercial_categories set price = coalesce((p->>'price')::numeric, price),
    label = coalesce(nullif(trim(p->>'label'),''), label),
    promo_eligible = coalesce((p->>'promo_eligible')::boolean, promo_eligible),
    commission_eligible = coalesce((p->>'commission_eligible')::boolean, commission_eligible),
    commission_confirmed = coalesce((p->>'commission_confirmed')::boolean, commission_confirmed) where key = p_key;
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'precio_categoria', 'commercial_category', p_key, jsonb_build_object('antes', to_jsonb(a), 'cambios', p));
end $$;

/** Los perfiles no se pueden escribir por tabla: el rol se cambia solo por acá. */
create function public.admin_asignar_rol(p_user uuid, p_role user_role) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); v_antes user_role;
begin
  if p_user = v then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if; -- nadie se cambia el suyo
  select role into v_antes from profiles where id = p_user for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  update profiles set role = p_role where id = p_user;
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'cambiar_rol', 'profile', p_user::text, jsonb_build_object('antes', v_antes, 'ahora', p_role));
end $$;

create function public.admin_guardar_comercial(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := _dueno(); a public.commercial_config;
begin
  select * into a from commercial_config for update;
  update commercial_config set
    promo_active = coalesce((p->>'promo_active')::boolean, promo_active),
    promo_amount = coalesce((p->>'promo_amount')::numeric, promo_amount),
    promo_min_qty = coalesce((p->>'promo_min_qty')::int, promo_min_qty),
    promo_starts_at = case when p ? 'promo_starts_at' then nullif(p->>'promo_starts_at','')::timestamptz else promo_starts_at end,
    promo_ends_at = case when p ? 'promo_ends_at' then nullif(p->>'promo_ends_at','')::timestamptz else promo_ends_at end,
    salary_casaca = coalesce((p->>'salary_casaca')::numeric, salary_casaca),
    salary_agave = coalesce((p->>'salary_agave')::numeric, salary_agave),
    commission_amount = coalesce((p->>'commission_amount')::numeric, commission_amount),
    transfer_hold_hours = coalesce((p->>'transfer_hold_hours')::int, transfer_hold_hours),
    mp_surcharge_pct = coalesce((p->>'mp_surcharge_pct')::numeric, mp_surcharge_pct),
    updated_at = now();
  insert into activity_logs(user_id, action, entity, entity_id, metadata_json)
  values (v, 'config_comercial', 'commercial_config', '1', jsonb_build_object('antes', to_jsonb(a), 'cambios', p));
end $$;

-- ---------------------------------------------------------------------------
-- 11. Permisos de ejecución
-- ---------------------------------------------------------------------------
-- En Postgres toda función nace ejecutable por cualquiera. Acá se cierra y se
-- abre de a una; las que empiezan con "_" no las llama nadie desde afuera.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and (p.proname like 'vendedor\_%' or p.proname in
      ('_producto_comercial','_categoria_comercial','_categoria_a_productos','_variante_comercial','_vendedor','_dueno','_promo_vigente',
       '_cotizar','_avisar','_pesos','_stock_a','_liberar_vencidas','_cobrar_pedido','_anular_pedido','_resumen_jornada','_venta_json',
       'comercial_publico','tomar_avisos','is_owner','admin_estado_pago','admin_estado_pedido','admin_confirmar_transferencia',
       'admin_anular_venta','admin_movimiento_caja','admin_resolver_solicitud','admin_liquidar','admin_guardar_categoria','admin_guardar_comercial','admin_asignar_rol'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.n like 'vendedor\_%' or f.n like 'admin\_%' or f.n = 'is_owner' then
      execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.n in ('comercial_publico','tomar_avisos') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end $$;
grant execute on function public.storefront_create_order(jsonb) to anon, authenticated;
