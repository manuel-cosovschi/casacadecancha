q <<'X' >/dev/null
insert into auth.users values('00000000-0000-0000-0000-000000000001','d@x'),('00000000-0000-0000-0000-000000000002','v@x'),('00000000-0000-0000-0000-000000000003','c@x');
delete from profiles;
insert into profiles(id,name,role) values('00000000-0000-0000-0000-000000000001','Dueño','owner'),('00000000-0000-0000-0000-000000000002','Vende','seller'),('00000000-0000-0000-0000-000000000003','Cli','customer');
create table t(k text primary key, v uuid);
do $$ declare c record; p uuid; w uuid; i int; begin
 for c in select key from commercial_categories loop
  insert into products(name,slug,price,unit_cost,commercial_category) values('P '||c.key,c.key,1,20000,c.key) returning id into p;
  insert into product_variants(product_id,size,stock_physical,variant_price) values(p,'M',10,99) returning id into w;
  insert into t values(c.key,w);
 end loop; end $$;
create function v(k text) returns uuid language sql security definer as 'select v from t where t.k=v.k';
create function it(a text, n int default 1, b text default null, m int default 1) returns jsonb language sql as $$select jsonb_build_array(jsonb_build_object('variant_id',v(a),'quantity',n))||case when b is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('variant_id',v(b),'quantity',m)) end$$;
create function tot(j jsonb) returns numeric language sql security definer as 'select sum((unit_price-unit_discount)*quantity) from _cotizar(j)';
create function ok(n text, c boolean) returns void language plpgsql as $$begin if c is true then raise notice 'OK   %',n; else raise exception 'FALLA %',n; end if; end$$;
create function falla(n text, sq text, e text) returns void language plpgsql as $$begin execute sq; raise exception 'FALLA % (no cortó)',n; exception when others then if sqlerrm like '%'||e||'%' then raise notice 'OK   %',n; else raise exception 'FALLA %: %',n,sqlerrm; end if; end$$;
create function soy(n int) returns void language sql as $$select set_config('t.uid','00000000-0000-0000-0000-00000000000'||n,false)$$;
create function st(k text) returns int language sql security definer as 'select stock_physical-stock_reserved from product_variants where id=v(k)';
X
q <<'X' 2>&1 | grep -E "OK|FALLA|ERROR" 
select ok('variant_price no pisa el precio central',(select count(*)=0 from product_variants where variant_price is not null));
-- los 8 ejemplos del pedido + reglas
select ok('1 ICON 60k', tot(it('icon'))=60000);
select ok('2 ICON 110k', tot(it('icon',2))=110000);
select ok('ICON+kit 105k', tot(it('icon',1,'kit_infantil'))=105000);
select ok('2 kits 100k', tot(it('kit_infantil',2))=100000);
select ok('Boca+River 130k', tot(it('jugador_boca_river',2))=130000);
select ok('2 jugador 120k', tot(it('jugador',2))=120000);
select ok('3 ICON 165k', tot(it('icon',3))=165000);
select ok('4 ICON 220k', tot(it('icon',4))=220000);
select ok('pelota + camiseta sin promo', tot(it('icon',1,'pelota_mundial',2))=130000);
select ok('2 ICON + pelota: pelota sin descuento', tot(it('icon',2,'pelota_mundial'))=145000);
select ok('pantalón participa', tot(it('pantalon_2006',1,'argentina_2006'))=100000);
select falla('cantidad negativa', $$select tot(it('icon',-1))$$,'CARRITO_INVALIDO');
-- permisos
set role authenticated; select soy(3);
select falla('un cliente no usa la caja','select vendedor_estado()','NO_AUTORIZADO');
select falla('un cliente no confirma pagos','select admin_confirmar_transferencia(gen_random_uuid())','NO_AUTORIZADO');
select soy(2);
select falla('vendedora no cambia precios',$$select admin_guardar_categoria('icon','{"price":1}')$$,'NO_AUTORIZADO');
select falla('vendedora no liquida',$$select admin_liquidar('00000000-0000-0000-0000-000000000002','x')$$,'NO_AUTORIZADO');
select falla('vendedora no usa _cotizar (trae costos)',$$select * from _cotizar('[]')$$,'permission denied');
select falla('vendedora no mueve stock directo',$$select _stock_a(gen_random_uuid(),'released','x')$$,'permission denied');
select ok('vendedora no lee config ni pedidos',(select count(*) from commercial_config)=0 and (select count(*) from orders)=0 and (select count(*) from caja_jornadas)=0);
select falla('vendedora no escribe comisiones',$$insert into comisiones(seller_id,order_id,kind,units,amount) values(auth.uid(),gen_random_uuid(),'venta',1,1)$$,'permission denied');
update product_variants set stock_physical=999; 
select ok('vendedora no modifica stock por tabla', st('icon')=10);
select ok('el catálogo no trae costos', vendedor_catalogo()::text not like '%cost%' and vendedor_catalogo()::text not like '%20000%');
-- caja
select falla('no vende sin caja',$$select vendedor_vender(it('icon'),'cash','clave-0000000000000',60000,60000)$$,'CAJA_CERRADA');
select falla('apertura negativa','select vendedor_abrir(-1)','IMPORTE_INVALIDO');
select vendedor_abrir(10000);
select ok('caja abierta, 0 ventas = 35.000', (vendedor_estado()->'resumen'->>'remuneracion')::numeric=35000);
select vendedor_abrir(99999);
select ok('abrir dos veces no duplica', (vendedor_estado()->'resumen'->>'efectivo_esperado')::numeric=10000);
create temp table r(n text, j jsonb);
insert into r select 'a',vendedor_vender(it('icon'),'cash','clave-aaaaaaaaaaaaaaa',60000,70000);
select ok('vuelto 10.000', (j->>'vuelto')::numeric=10000 and j->>'pago'='paid') from r where n='a';
select ok('baja stock', st('icon')=9);
select ok('entra 60.000 y no 70.000', (vendedor_estado()->'resumen'->>'efectivo_esperado')::numeric=70000);
select ok('comisión 1.200', (vendedor_estado()->'resumen'->>'comisiones')::numeric=1200);
insert into r select 'a2',vendedor_vender(it('icon'),'cash','clave-aaaaaaaaaaaaaaa',60000,70000);
select ok('doble clic: misma venta', (select count(distinct j->>'numero')=1 from r) and st('icon')=9);
select falla('falta efectivo',$$select vendedor_vender(it('icon'),'cash','clave-bbbbbbbbbbbbbbb',60000,50000)$$,'FALTA_EFECTIVO');
select falla('precio trucho',$$select vendedor_vender(it('icon'),'cash','clave-ccccccccccccccc',1,50000)$$,'PRECIO_CAMBIO');
select falla('sin stock',$$select vendedor_vender(it('icon',11),'cash','clave-ddddddddddddddd',605000,605000)$$,'SIN_STOCK');
select ok('una venta que falla no deja rastro', st('icon')=9);
-- pantalón/pelota sin comisión definida
insert into r select 'p',vendedor_vender(it('pantalon_2006',1,'pelota_mundial'),'cash','clave-ppppppppppppppp',100000,100000);
select ok('pantalón y pelota no comisionan hasta definirlo', (vendedor_estado()->'resumen'->>'comisiones')::numeric=1200);
-- transferencia
insert into r select 't',vendedor_vender(it('kit_infantil',2),'transfer','clave-ttttttttttttttt',100000);
select ok('transferencia pendiente reserva y no suma', st('kit_infantil')=8 and (vendedor_estado()->'resumen'->>'comisiones')::numeric=1200 and (vendedor_estado()->'resumen'->>'pendientes')='1' and (vendedor_estado()->'resumen'->>'transferencias')::numeric=0);
select falla('vendedora no confirma', format('select admin_confirmar_transferencia(%L)',(select j->>'id' from r where n='t')),'NO_AUTORIZADO');
insert into r select 't2',vendedor_vender(it('kit_infantil'),'transfer','clave-uuuuuuuuuuuuuuu',55000);
select soy(1);
select admin_confirmar_transferencia((select (j->>'id')::uuid from r where n='t'),'ref1'); select admin_confirmar_transferencia((select (j->>'id')::uuid from r where n='t'),'ref1');
select admin_anular_venta((select (j->>'id')::uuid from r where n='t2'),'No entró la plata');
select soy(2);
select ok('acreditada suma 2 comisiones una sola vez', (vendedor_estado()->'resumen'->>'comisiones')::numeric=3600 and (vendedor_estado()->'resumen'->>'transferencias')::numeric=100000);
select ok('rechazada devuelve la reserva', st('kit_infantil')=8 and (vendedor_estado()->'resumen'->>'pendientes')='0');
-- anulación
select falla('anular sin motivo', format('select vendedor_solicitar(%L,%L,%L)','anulacion','',(select j->>'id' from r where n='a')),'FALTA_MOTIVO');
select vendedor_solicitar('anulacion','Se arrepintió',(select (j->>'id')::uuid from r where n='a'));
select vendedor_solicitar('anulacion','Se arrepintió',(select (j->>'id')::uuid from r where n='a'));
select ok('pedir no anula', st('icon')=9);
select soy(1);
select ok('un solo pedido de anulación', (select count(*)=1 from caja_solicitudes));
select admin_resolver_solicitud((select id from caja_solicitudes),true); select admin_resolver_solicitud((select id from caja_solicitudes),true);
select admin_anular_venta((select (j->>'id')::uuid from r where n='a'),'otra vez');
select soy(2);
select ok('anulada: vuelve stock, plata y comisión, una vez', st('icon')=10 and (vendedor_estado()->'resumen'->>'efectivo_esperado')::numeric=110000 and (vendedor_estado()->'resumen'->>'comisiones')::numeric=2400);
select falla('retiro sin importe',$$select vendedor_solicitar('retiro','banco')$$,'IMPORTE_INVALIDO');
select vendedor_solicitar('retiro','Lo lleva el dueño',null,20000);
select soy(1); select admin_resolver_solicitud((select id from caja_solicitudes where kind='retiro'),true);
select soy(2); select ok('retiro aprobado resta', (vendedor_estado()->'resumen'->>'efectivo_esperado')::numeric=90000);
-- cierre
insert into r select 'c',vendedor_cerrar(85000, jsonb_build_array(jsonb_build_object('id',v('icon'),'contado',9)),'');
select ok('cierre: faltan 5.000 y 1 diferencia de stock', (j->>'diferencia')::numeric=-5000 and j->>'diferencias_stock'='1') from r where n='c';
select falla('no se cierra dos veces','select vendedor_cerrar(1)','CAJA_CERRADA');
select vendedor_abrir(0);
select ok('reabrir el mismo día no paga otro sueldo', (vendedor_estado()->'resumen'->>'sueldo')::numeric=0 and (vendedor_ganancias()->'hoy'->>'sueldo')::numeric=35000);
select ok('ganancias por cobrar', (vendedor_ganancias()->>'por_cobrar')::numeric=37400);
select soy(1);
select falla('jornada cerrada no se toca', format('select admin_movimiento_caja(%L,%L,1,%L)',(select id from caja_jornadas where status='cerrada'),'correccion','abc'),'CAJA_CERRADA');
select admin_liquidar('00000000-0000-0000-0000-000000000002','Efectivo');
select ok('Casaca asienta 17.500 + comisiones, no 35.000', (select amount=19900 from expenses where category='Sueldos y comisiones'));
select falla('no se paga dos veces',$$select admin_liquidar('00000000-0000-0000-0000-000000000002','x')$$,'NADA_PARA_LIQUIDAR');
-- precio y promo desde un lugar
select admin_guardar_categoria('icon','{"price":62000}'); reset role;
select ok('precio cambia el producto', (select price=62000 from products where slug='icon') and tot(it('icon',2))=114000);
select ok('la venta vieja conserva el precio', (select unit_price=60000 from order_items where product_name='P icon' limit 1));
set role authenticated; select admin_guardar_comercial('{"promo_amount":7000,"promo_min_qty":3}'); reset role;
select ok('promo editable', tot(it('icon',2))=124000 and tot(it('icon',3))=165000);
set role authenticated; select admin_guardar_comercial('{"promo_active":false}'); reset role; select ok('promo apagable', tot(it('icon',3))=186000 and not (comercial_publico()->'promo'->>'active')::boolean);
set role authenticated; select admin_guardar_comercial('{"promo_active":true,"promo_amount":5000,"promo_min_qty":2,"promo_ends_at":"2020-01-01"}'); reset role; select ok('promo vencida no corre', tot(it('icon',2))=124000);
set role authenticated; select admin_guardar_comercial('{"promo_ends_at":""}'); select admin_guardar_categoria('icon','{"price":60000}'); reset role;
update products set promo_override=false where slug='icon'; select ok('producto fuera de la promo', tot(it('icon',2))=120000); update products set promo_override=null where slug='icon';
-- web
set role anon; select set_config('t.uid','',false);
create function pg_temp.w(i jsonb, tt numeric, m text default 'transfer') returns text language sql as $$select storefront_create_order(jsonb_build_object('customer','{"first_name":"A"}'::jsonb,'order',jsonb_build_object('payment_method',m,'shipping_cost',3000,'total',1,'subtotal',1),'items',i,'expected_total',tt))$$;
select ok('web: recalcula y reserva', pg_temp.w(it('icon',2),113000) is not null and st('icon')=8);
select falla('web: total distinto corta',$$select pg_temp.w(it('icon'),1)$$,'PRECIO_CAMBIO');
select falla('web: sin stock',$$select pg_temp.w(it('icon',9),498000)$$,'SIN_STOCK');
select falla('anon no usa la caja','select vendedor_estado()','permission denied');
select ok('MP crea', pg_temp.w(it('jugador'),68000,'mercadopago') is not null);
reset role;
select mp_confirm_payment((select order_number from orders where payment_method='mercadopago'),'1','approved','s3'); select mp_confirm_payment((select order_number from orders where payment_method='mercadopago'),'1','approved','s3'); select mp_confirm_payment((select order_number from orders where payment_method='mercadopago'),'1','pending','s3');
select ok('MP aprobado descuenta una vez y no retrocede', (select stock_physical=9 and stock_reserved=0 from product_variants where id=v('jugador')) and (select payment_status='paid' from orders where payment_method='mercadopago'));
update orders set reserved_until=now()-interval '1 minute' where channel='web' and payment_method='transfer';
set role authenticated; select soy(2); select vendedor_catalogo(); reset role;
select ok('reserva vencida se libera', st('icon')=10);
select ok('avisos sin repetir', (select count(*)=count(distinct key) from avisos) and (select count(*) from tomar_avisos('s3'))>5 and (select count(*) from tomar_avisos('s3'))=0 and (select count(*) from tomar_avisos('mal'))=0);
-- cierre automático de las 23:30 (hora argentina)
update caja_jornadas set opened_at='2026-03-02 18:00-03' where status='abierta';
select ok('23:29 todavía no cierra', _cerrar_olvidadas('2026-03-02 23:29-03')=0);
select ok('23:30 cierra una vez', _cerrar_olvidadas('2026-03-02 23:30-03')=1 and _cerrar_olvidadas('2026-03-02 23:40-03')=0);
select ok('queda sin contar, no en cero', (select counted_cash is null and cash_difference is null and expected_cash is not null and status='cerrada' from caja_jornadas where (summary->>'cierre_automatico')::boolean));
set role authenticated; select soy(2);
select falla('la vendedora no carga el conteo', format('select admin_contar_caja(%L,1)',(select id from caja_jornadas limit 1)),'NO_AUTORIZADO');
select falla('nadie la cierra a mano por esa puerta','select _cerrar_olvidadas()','permission denied');
select falla('cerrada no vende',$$select vendedor_vender(it('jugador'),'cash','despues-del-cierre-1',65000,65000)$$,'CAJA_CERRADA');
select soy(1);
select admin_contar_caja((select id from caja_jornadas where counted_cash is null), 1000);
select ok('el dueño carga el conteo y sale la diferencia', (select cash_difference=1000-expected_cash from caja_jornadas where (summary->>'cierre_automatico')::boolean));
select falla('se carga una sola vez', format('select admin_contar_caja(%L,1)',(select id from caja_jornadas where (summary->>'cierre_automatico')::boolean)),'CAJA_CERRADA');
select soy(2); select vendedor_abrir(0); reset role;
select ok('abierta después de las 23:30 sigue esa noche', (select _cerrar_olvidadas(opened_at + interval '1 second')=0 from caja_jornadas where status='abierta'));
update product_variants set stock_physical=1 where id=v('icon');
X
# última unidad: 6 cajas/web a la vez
q -Atc "insert into auth.users values('00000000-0000-0000-0000-000000000004','w@x') on conflict do nothing; insert into profiles(id,name,role) values('00000000-0000-0000-0000-000000000004','V2','seller') on conflict(id) do update set role='seller'; select set_config('t.uid','00000000-0000-0000-0000-000000000004',false); select vendedor_abrir(0) is not null" >/dev/null
for i in 1 2 3; do
 q -Atc "set role authenticated; select soy(2); select vendedor_vender(it('icon'),'cash','carrera-0000000000$i',60000,60000)->>'numero'" >$D/c$i 2>&1 &
 q -Atc "set role authenticated; select soy(4); select vendedor_vender(it('icon'),'cash','carrera-4000000000$i',60000,60000)->>'numero'" >$D/c4$i 2>&1 &
 q -Atc "set role anon; select storefront_create_order(jsonb_build_object('customer','{}'::jsonb,'order','{\"payment_method\":\"transfer\"}'::jsonb,'items',it('icon')))" >$D/w$i 2>&1 & done; wait || true
echo "carrera por la última unidad: ventas=$(cat $D/c? $D/c4? $D/w? | grep -c '^CDC') rechazadas=$(cat $D/c? $D/c4? $D/w? | grep -c SIN_STOCK) stock=$(q -Atc "select stock_physical,stock_reserved from product_variants where id=v('icon')")"
for i in 1 2 3 4; do q -Atc "set role authenticated; select soy(2); select vendedor_vender(it('jugador'),'cash','mismo-toque-00000000',65000,65000)->>'numero'" >$D/d$i 2>&1 & done; wait || true
cat $D/c? $D/c4? $D/w? | grep -oE "^CDC|SIN_STOCK|deadlock|CAJA_CERRADA|PRECIO_CAMBIO" | sort | uniq -c; echo "4 toques juntos: $(cat $D/d? | grep '^CDC' | sort -u | wc -l) venta distinta, $(cat $D/d? | grep -c '^CDC') respuestas"
