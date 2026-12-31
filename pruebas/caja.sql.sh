# Prueba la caja, la promo y el stock contra un Postgres 16 local y descartable (no toca producción).
# Uso, como root: bash pruebas/caja.sql.sh
set -e
R=$(cd "$(dirname "$0")/.." && pwd); B=/usr/lib/postgresql/16/bin
D=$(mktemp -d /tmp/pgcdc.XXXX); chown postgres $D; export D
su postgres -c "$B/initdb -D $D/d -A trust >/dev/null && $B/pg_ctl -D $D/d -o '-p 5499 -k $D -c listen_addresses= -c fsync=off' -l $D/log -w start >/dev/null"
trap "su postgres -c '$B/pg_ctl -D $D/d -m immediate stop >/dev/null'; rm -rf $D" EXIT
q(){ psql -h $D -p 5499 -U postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
q -c "create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb); create function auth.uid() returns uuid language sql stable as \$\$select nullif(current_setting('t.uid',true),'')::uuid\$\$"
q -f $R/supabase/migrations/0001_schema.sql >/dev/null 2>&1; q -f $R/supabase/migrations/0002_rls.sql >/dev/null 2>&1
q <<'X' >/dev/null
alter type user_role add value if not exists 'customer';
alter table products add transfer_discount boolean not null default true, add preorder boolean not null default false, add mystery_box boolean not null default false, add mystery_qty int not null default 1;
alter table product_variants add encargo_reserved int not null default 0;
alter table orders add coupon_code text, add coupon_discount numeric default 0, add tracking_ref text, add dni text, add delivery_status text;
alter table profiles add username text;
create table if not exists push_config(id int primary key, secret text); insert into push_config values(1,'s3');
drop policy if exists pub_read_products on products; create policy pub_read_products on products for select using(active);
grant usage on schema public to anon, authenticated; grant select,insert,update,delete on all tables in schema public to authenticated;
X
q -f $R/supabase/migrations/0056_rol_vendedora.sql; q -f $R/supabase/migrations/0057_precios_promo_y_caja.sql; q -f $R/supabase/migrations/0061_cierre_automatico_de_caja.sql
. "$(dirname "$0")/casos.sh"
