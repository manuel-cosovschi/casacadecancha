-- La tienda lee siempre como visitante (`src/lib/supabase/public.ts`), y `anon`
-- solo puede pedir las columnas sin costos. Pero estas dos políticas también
-- valían para cualquiera con sesión, y `authenticated` sí tiene la columna de
-- costo: una clienta registrada o la vendedora podían leerlos por la API.
--
-- Va DESPUÉS de publicar el código nuevo: el anterior leía la tienda con sesión.
alter policy pub_read_products on public.products to anon;
alter policy pub_read_variants on public.product_variants to anon;
