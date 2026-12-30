-- =====================================================================
-- CASACA DE CANCHA — Stock según el recuento físico del 30/12/2026
--
-- Se corre UNA sola vez, entero, en Supabase → SQL Editor. Es una sola
-- transacción: si algo no cierra (por ejemplo, si no suma 23 unidades),
-- corta con un mensaje y no cambia nada.
--
--  * Lo que está en la lista del dueño queda disponible en esa cantidad.
--  * Todo lo demás queda en 0. No se borra ningún producto ni talle.
--  * Lo que no estaba en el catálogo se crea como BORRADOR: le falta foto,
--    y a dos kits les falta el talle.
--  * No toca precios de productos existentes, encargos ni pedidos.
--  * El stock anterior queda guardado en `stock_antes_recuento_20261230`.
--
-- `encargo_reserved` se pone en 0 porque el dueño pidió que la web muestre
-- exactamente la lista. OJO: si después se edita un encargo sin entregar, el
-- panel recalcula esa reserva y vuelve a descontarla.
-- =====================================================================
begin;

do $$ begin
  if to_regclass('public.stock_antes_recuento_20261230') is not null then
    raise exception 'Este recuento ya se aplicó. Correrlo de nuevo pisaría las ventas hechas después.';
  end if;
end $$;

-- Que no entre una venta mientras se pisa el stock.
lock table public.product_variants in share row exclusive mode;

create table public.stock_antes_recuento_20261230 as
  select v.id as variant_id, v.product_id, v.size, v.stock_physical,
         v.stock_reserved, v.encargo_reserved, now() as guardado
    from public.product_variants v;
-- Sin políticas: no se lee ni se escribe con la clave pública ni desde el panel.
alter table public.stock_antes_recuento_20261230 enable row level security;
revoke all on public.stock_antes_recuento_20261230 from anon, authenticated;

create temp table recuento (slug text, size text, qty int) on commit drop;
insert into recuento values
  ('camiseta-argentina-2006-messi',                       'XL', 1),
  ('camiseta-argentina-titular-2026-g5',                  'L',  1),
  ('camiseta-brasil-2002-ronaldo-importada',              'XL', 1),
  ('camiseta-barcelona-edicion-especial-25-26-importada', 'M',  1),
  ('camiseta-barcelona-2009-roma',                        'XL', 1),
  ('camiseta-japon-titular-26-27-importada',              'L',  2),
  ('camiseta-japon-titular-26-27-importada',              'XL', 2),
  ('camiseta-newcastle-icon-importada',                   'L',  1),
  ('camiseta-ajax-icon-importada',                        'M',  1),
  ('camiseta-liverpool-icon-negra-importada',             'L',  1),
  ('camiseta-liverpool-icon-verde-importada',             'M',  1),
  ('camiseta-liverpool-icon-verde-importada',             'L',  1),
  ('camiseta-real-madrid-icon-importada',                 'M',  1),
  ('camiseta-river-2026-climacool-importada',             'L',  1),
  ('camiseta-boca-jugador-importada',                     'XL', 1),
  ('kit-infantil-barcelona-25-26-lamine-yamal',           null, 1),
  ('kit-infantil-river',                                  '24', 1),
  ('kit-infantil-boca-climacool',                         null, 1),
  ('pantalon-argentina-2006-importado',                   'XL', 1);

-- Un pedido web sin cerrar tiene unidades apartadas: hay que resolverlo antes.
do $$ declare v text; begin
  select string_agg(p.name || ' ' || coalesce(v2.size, ''), ', ') into v
    from public.product_variants v2
    join public.products p on p.id = v2.product_id
    join recuento r on r.slug = p.slug
     and lower(trim(r.size)) = lower(trim(v2.size))
   where v2.stock_reserved <> 0;
  if v is not null then
    raise exception 'Hay pedidos web pendientes que apartaron stock de: %. Cerralos o cancelalos y volvé a correr.', v;
  end if;
end $$;

-- ---------- Productos que no estaban en el catálogo (borradores) ----------
insert into public.products (name, slug, short_description, description, price, category_id, badge, active, transfer_discount)
select n.name, n.slug, n.corta, n.larga || E'\n\nProducto no oficial.', n.price,
       (select id from public.categories where slug = n.cat), 'Importada', false, false
from (values
  ('Camiseta Real Madrid Icon — Importada', 'camiseta-real-madrid-icon-importada', 'camisetas', 60000,
   'Importada · Icon', 'Camiseta de Real Madrid, colección Icon. Importada de alta calidad, pensada para vestir.'),
  ('Camiseta River 2026 Climacool — Importada', 'camiseta-river-2026-climacool-importada', 'camisetas', 70000,
   'Importada · Calidad jugador', 'Camiseta de River 2026 Climacool. Importada, calidad jugador.'),
  ('Camiseta Boca — Importada, calidad jugador', 'camiseta-boca-jugador-importada', 'camisetas', 70000,
   'Importada · Calidad jugador', 'Camiseta de Boca. Importada, calidad jugador.'),
  ('Kit infantil Barcelona 25/26 Lamine Yamal #19 — Importado', 'kit-infantil-barcelona-25-26-lamine-yamal', 'ninos', 55000,
   'Importado · Camiseta y short', 'Kit infantil de Barcelona 2025/26, dorsal 19 de Lamine Yamal. Importado, calidad jugador. Incluye camiseta y short.'),
  ('Kit infantil River — Importado', 'kit-infantil-river', 'ninos', 55000,
   'Importado · Camiseta y short', 'Kit infantil de River. Importado, calidad jugador. Incluye camiseta y short.'),
  ('Kit infantil Boca Climacool — Importado', 'kit-infantil-boca-climacool', 'ninos', 55000,
   'Importado · Camiseta y short', 'Kit infantil de Boca Climacool. Importado, calidad jugador. Incluye camiseta y short.'),
  ('Pantalón Argentina 2006 — Importado', 'pantalon-argentina-2006-importado', 'accesorios', 65000,
   'Importado · Retro 2006', 'Pantalón de Argentina 2006. Importado.')
) as n(name, slug, cat, price, corta, larga)
where not exists (select 1 from public.products p where p.slug = n.slug);

-- Talles que falten. Los pendientes quedan sin talle y apagados: no se pueden cobrar.
insert into public.product_variants (product_id, size, active)
select p.id, r.size, r.size is not null
  from recuento r join public.products p on p.slug = r.slug
 where not exists (
   select 1 from public.product_variants v
    where v.product_id = p.id
      and lower(trim(v.size)) is not distinct from lower(trim(r.size)));

-- ---------- Pelota: ya existía como "Pelota Mundial 2026" ----------
create temp table pelota on commit drop as
  select id from public.products where name ilike '%pelota%';
do $$ begin
  if (select count(*) from pelota) > 1 then
    raise exception 'Hay más de un producto "Pelota" en el catálogo: decime cuál es.';
  end if;
end $$;
with nueva as (
  insert into public.products (name, slug, short_description, description, price, category_id, badge, active, transfer_discount)
  select 'Pelota de fútbol réplica del Mundial', 'pelota-replica-mundial', 'Importada · Réplica',
         E'Pelota de fútbol, réplica del Mundial. Importada.\n\nProducto no oficial.', 35000,
         (select id from public.categories where slug = 'accesorios'), 'Importada', false, false
   where not exists (select 1 from pelota)
  returning id
)
insert into pelota select id from nueva;
insert into public.product_variants (product_id, size, active)
select id, 'Único', true from pelota
 where not exists (select 1 from public.product_variants v where v.product_id = pelota.id);
-- Está en stock y vuelve a la venta: precio confirmado y, si tiene foto, visible.
update public.products p
   set price = 35000,
       active = exists (select 1 from public.product_images i where i.product_id = p.id)
 where p.id in (select id from pelota);

-- ---------- Poner el stock ----------
create temp table meta on commit drop as
  select v.id as variant_id, v.stock_physical as antes, coalesce(
    (select r.qty from recuento r join public.products p on p.slug = r.slug
      where p.id = v.product_id
        and lower(trim(r.size)) is not distinct from lower(trim(v.size))),
    case when v.id = (select v2.id from public.product_variants v2
                       where v2.product_id in (select id from pelota)
                       order by v2.active desc, v2.created_at, v2.id limit 1) then 2 end,
    0) as nuevo
  from public.product_variants v;

update public.product_variants v
   set stock_physical = m.nuevo, encargo_reserved = 0
  from meta m where m.variant_id = v.id;
-- Un talle de la lista que estuviera apagado se prende (menos los pendientes).
update public.product_variants v set active = true
  from meta m where m.variant_id = v.id and m.nuevo > 0 and v.size is not null and not v.active;

insert into public.inventory_movements (variant_id, type, quantity, reason)
select variant_id, 'ajuste', nuevo - antes, 'Recuento físico 30/12/2026'
  from meta where nuevo <> antes;

-- ---------- Control: tiene que dar exactamente la lista ----------
do $$ declare n int; begin
  select sum(stock_physical) into n from public.product_variants;
  if n is distinct from 23 then
    raise exception 'El stock dio % unidades en vez de 23. No se cambió nada.', n;
  end if;
  if exists (select 1 from public.product_variants v join meta m on m.variant_id = v.id
              where m.nuevo > 0 and v.stock_reserved <> 0) then
    raise exception 'Hay stock apartado por un pedido web en un producto de la lista. No se cambió nada.';
  end if;
end $$;

commit;

-- Resultado: las 23 unidades, y si cada una ya se ve en la web.
select p.name as producto, coalesce(v.size, 'TALLE PENDIENTE') as talle,
       v.stock_physical as unidades, p.price as precio_de_lista,
       case when p.active and v.active then 'Publicado' else 'Borrador' end as estado
  from public.product_variants v join public.products p on p.id = v.product_id
 where v.stock_physical > 0
 order by estado desc, p.name, v.sort_order;
