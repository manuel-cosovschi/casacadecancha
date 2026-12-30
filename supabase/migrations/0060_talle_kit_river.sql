-- El dueño pidió usar en los kits los talles del listado de compra (L, M, M):
-- el de River deja de figurar como "24".
update public.product_variants v set size = 'M'
  from public.products p
 where p.id = v.product_id and p.slug = 'kit-infantil-river-titular-25-26' and v.size = '24';
