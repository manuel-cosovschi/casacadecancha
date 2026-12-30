-- El catálogo queda igual a la lista del dueño del 30/12/2026: cada producto en
-- su categoría de precio, publicados solo los que tiene en la mano y sin ningún
-- otro descuento que la promo por cantidad.
--
-- No borra nada: lo que no está en la lista se despublica y se puede volver a
-- publicar desde el panel. Correrla dos veces da lo mismo.

create temp table lista (slug text primary key, cat text not null) on commit drop;
insert into lista values
  ('camiseta-argentina-2006-messi', 'argentina_2006'),
  ('camiseta-argentina-titular-2026-g5', 'jugador'),
  ('camiseta-brasil-2002-ronaldo-importada', 'jugador'),
  ('camiseta-barcelona-edicion-especial-25-26-importada', 'jugador'),
  ('camiseta-barcelona-2009-roma', 'jugador'),
  ('camiseta-japon-titular-26-27-importada', 'jugador'),
  ('camiseta-river-titular-26-27-importada', 'jugador_boca_river'),
  ('camiseta-boca-titular-26-27-importada', 'jugador_boca_river'),
  ('camiseta-newcastle-icon-importada', 'icon'),
  ('camiseta-ajax-icon-importada', 'icon'),
  ('camiseta-liverpool-icon-negra-importada', 'icon'),
  ('camiseta-liverpool-icon-verde-importada', 'icon'),
  ('camiseta-real-madrid-icon-importada', 'icon'),
  ('kit-infantil-barcelona-25-26-lamine-yamal', 'kit_infantil'),
  ('kit-infantil-boca-titular-25-26', 'kit_infantil'),
  ('kit-infantil-river-titular-25-26', 'kit_infantil'),
  ('pantalon-argentina-2006-importado', 'pantalon_2006'),
  ('pelota-mundial-2026-trionda', 'pelota_mundial');

do $$ declare v text; begin
  select string_agg(l.slug, ', ') into v from lista l where not exists (select 1 from public.products p where p.slug = l.slug);
  if v is not null then raise exception 'Faltan productos de la lista: %', v; end if;
end $$;

-- El dueño confirmó $1.200 por unidad en todos los productos, pantalón y pelotas incluidos.
update public.commercial_categories set commission_eligible = true, commission_confirmed = true
 where not (commission_eligible and commission_confirmed);

-- ---------- Textos que contradecían la lista ----------
update public.products set
  name = replace(name, ' — adidas Originals', ' — Importada'),
  short_description = replace(short_description, ' · adidas Originals', ''),
  description = replace(replace(description, ', línea adidas Originals', ''), 'Línea Icon (adidas Originals)', 'Línea Icon, pensada para vestir')
 where slug in (select slug from lista where cat = 'icon');
update public.products set
  short_description = 'Importada · Calidad jugador',
  description = replace(description, 'Transferencia bancaria con 10 % de descuento', 'Transferencia bancaria')
 where slug = 'camiseta-argentina-titular-2026-g5';
update public.products set description = replace(description, E'dorsal 9\n\\n\n', E'dorsal 9\n\n')
 where slug = 'camiseta-brasil-2002-ronaldo-importada';
update public.products set
  short_description = 'Importada · Calidad jugador · Edición especial 25/26',
  description = replace(replace(description, E'\n✅ No es versión jugador: el corte es menos estilizado', ''),
    'Importada, edición especial', 'Importada, calidad jugador, edición especial')
 where slug = 'camiseta-barcelona-edicion-especial-25-26-importada';
update public.products set
  description = E'Camiseta de Real Madrid colección Icon, azul con tiras amarillas. Importada de alta calidad, pensada para vestir.\n\nProducto no oficial.'
 where slug = 'camiseta-real-madrid-icon-importada';
update public.products set
  description = replace(description, 'Incluye camiseta y short.', 'Incluye camiseta y short (la foto muestra la camiseta).')
 where slug in ('kit-infantil-boca-titular-25-26', 'kit-infantil-river-titular-25-26')
   and description not like '%la foto muestra%';
update public.products set badge = 'Importado' where slug like 'kit-infantil-%' or slug = 'pantalon-argentina-2006-importado';
update public.products set short_description = 'Réplica del Mundial 2026 · Tamaño 5', badge = 'Réplica' where slug = 'pelota-mundial-2026-trionda';

-- ---------- Categoría de precio (un trigger copia el precio) ----------
update public.products p set commercial_category = l.cat, transfer_discount = false, mystery_box = false
  from lista l where l.slug = p.slug;

update public.product_variants v set sort_order = t.o
  from (values ('S',1),('M',2),('L',3),('XL',4),('XXL',5)) t(talle, o), public.products p
 where p.id = v.product_id and p.slug in (select slug from lista) and v.size = t.talle and v.sort_order <> t.o;

-- ---------- Fotos nuevas, solo donde no hay ninguna ----------
insert into public.product_images (product_id, url, alt_text, is_primary, sort_order)
select p.id, '/productos/' || f.archivo, p.name, true, 0
  from (values
    ('camiseta-river-titular-26-27-importada', 'river-titular-26-27.webp'),
    ('camiseta-boca-titular-26-27-importada', 'boca-titular-26-27.webp'),
    ('kit-infantil-barcelona-25-26-lamine-yamal', 'kit-barcelona-25-26.webp'),
    ('kit-infantil-boca-titular-25-26', 'kit-boca-25-26.webp'),
    ('kit-infantil-river-titular-25-26', 'kit-river-25-26.webp'),
    ('pantalon-argentina-2006-importado', 'pantalon-argentina-2006.webp')) f(slug, archivo)
  join public.products p on p.slug = f.slug
 where not exists (select 1 from public.product_images i where i.product_id = p.id);

-- ---------- Colecciones ----------
insert into public.collection_products (collection_id, product_id)
select c.id, p.id from (values
    ('actuales', 'camiseta-river-titular-26-27-importada'),
    ('actuales', 'camiseta-boca-titular-26-27-importada'),
    ('actuales', 'camiseta-barcelona-edicion-especial-25-26-importada'),
    ('ediciones-especiales', 'camiseta-real-madrid-icon-importada'),
    ('retro', 'pantalon-argentina-2006-importado'),
    ('mundial-2026', 'camiseta-japon-titular-26-27-importada'),
    ('mundial-2026', 'pelota-mundial-2026-trionda')) x(col, slug)
  join public.collections c on c.slug = x.col join public.products p on p.slug = x.slug
 where not exists (select 1 from public.collection_products cp where cp.collection_id = c.id and cp.product_id = p.id);

-- ---------- Publicados: la lista y nada más ----------
update public.products set active = slug in (select slug from lista);
update public.products set featured = slug in ('camiseta-argentina-titular-2026-g5', 'camiseta-boca-titular-26-27-importada',
  'camiseta-river-titular-26-27-importada', 'camiseta-brasil-2002-ronaldo-importada', 'camiseta-argentina-2006-messi',
  'camiseta-barcelona-2009-roma', 'camiseta-liverpool-icon-negra-importada', 'kit-infantil-barcelona-25-26-lamine-yamal')
 where active;

-- ---------- Ningún otro descuento ----------
update public.promotions set active = false where active;
update public.loyalty_config set active = false where active;
update public.store_settings set value_json = value_json || '{"discount_percent": 0}' where key = 'payments_transfer';
update public.store_settings set value_json = value_json || '{"descriptor": "Camisetas e indumentaria de fútbol."}' where key = 'brand';
update public.store_settings set value_json = value_json || '{"subtitle": "Camisetas para vivir cada partido con tus colores. Desde Mar del Plata a todo el país."}' where key = 'hero';
update public.store_settings set value_json = value_json || '{"description": "Camisetas de fútbol importadas, retro, colección ICON y kits para niños. Desde Mar del Plata a todo el país."}' where key = 'seo';
update public.categories set active = false where slug = 'buzos';
update public.faqs set answer = 'Aceptamos transferencia bancaria y Mercado Pago, al mismo precio. En ventas presenciales, efectivo o transferencia.'
 where question = '¿Qué medios de pago aceptan?';

-- ---------- Control ----------
do $$ declare n int; v text; begin
  select count(*) into n from public.products where active;
  if n <> 18 then raise exception 'Quedaron % productos publicados en vez de 18.', n; end if;
  select string_agg(p.slug || ' ' || p.price, ', ') into v
    from public.products p join public.commercial_categories c on c.key = p.commercial_category
   where p.active and p.price <> c.price;
  if v is not null then raise exception 'Precios que no coinciden: %', v; end if;
end $$;
