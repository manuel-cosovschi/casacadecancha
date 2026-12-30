-- Cuenta para transferencias: alias, CVU y titular nuevos (30/12/2026).
--
-- Van los tres juntos en un solo UPDATE: un alias de una cuenta con el CVU de
-- otra haría que parte de los clientes transfiera a la cuenta vieja.
-- "Billetera virtual" porque el número es un CVU que no es de Mercado Pago; el
-- nombre exacto se puede poner en Admin → Configuración.
update public.store_settings
   set value_json = coalesce(value_json, '{}'::jsonb) || jsonb_build_object(
         'alias',  'casacas.cancha.pago',
         'cbu',    '0000168300000001768312',
         'holder', 'Manuel Cosovschi',
         'bank',   'Billetera virtual'),
       updated_at = now()
 where key = 'payments_transfer'
returning value_json->>'alias' as alias, value_json->>'cbu' as cvu,
          value_json->>'holder' as titular, value_json->>'bank' as billetera;

-- La pelota vuelve a la venta: su texto prometía un 10% que ya no existe.
update public.products set description = replace(description, 'Transferencia bancaria con 10 % de descuento', 'Transferencia bancaria') where slug = 'pelota-mundial-2026-trionda';
