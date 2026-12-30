-- Rol para la vendedora que atiende la caja.
--
-- Va solo en su migración: Postgres no deja usar un valor nuevo de un enum en la
-- misma transacción en la que se lo crea.
--
-- No entra en `is_admin()` ni en `is_staff_writer()`, así que ninguna política
-- del panel la alcanza: todo lo que puede hacer pasa por las funciones
-- `vendedor_*` de la 0057.
alter type public.user_role add value if not exists 'seller';
