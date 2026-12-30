import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/admin/ui';
import { createClient } from '@/lib/supabase/server';
import { isOwnerRole, requireAdmin } from '@/lib/admin/auth';
import { Categoria, Promo, Reglas } from './Formularios';

export default async function ComercialPage() {
  const me = await requireAdmin();
  if (!isOwnerRole(me.role)) redirect('/admin');
  const db = await createClient();
  const [{ data: categorias }, { data: config }] = await Promise.all([
    db.from('commercial_categories').select('*').order('sort_order'),
    db.from('commercial_config').select('*').maybeSingle(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Precios y promo"
        description="Lo que cambies acá se actualiza en la web, la caja y la app de la vendedora. Las ventas hechas conservan su precio."
      />
      <section className="card p-5">
        <h2 className="mb-2 text-lg font-bold">Precios por categoría</h2>
        {(categorias ?? []).map((c: any) => <Categoria key={c.key} c={c} />)}
      </section>
      {config && (
        <>
          <section className="card p-5">
            <h2 className="mb-1 text-lg font-bold">Promo por cantidad</h2>
            <p className="mb-4 text-sm text-navy/70">
              Es el único descuento y se aplica solo. Para que un producto puntual entre o quede afuera, cambialo en su ficha.
            </p>
            <Promo c={config} />
          </section>
          <section className="card p-5">
            <h2 className="mb-4 text-lg font-bold">Sueldo, comisión y cobros</h2>
            <Reglas c={config} />
          </section>
        </>
      )}
      <section className="card p-5">
        <h2 className="mb-3 text-lg font-bold">También se configura</h2>
        <ul className="grid gap-2 text-sm font-semibold sm:grid-cols-2">
          <li><Link className="underline" href="/admin/configuracion">Alias, CVU y medios de pago</Link></li>
          <li><Link className="underline" href="/admin/contenido">Banners y textos de la web</Link></li>
          <li><Link className="underline" href="/admin/productos">Productos destacados y categoría de cada uno</Link></li>
          <li><Link className="underline" href="/admin/faq">Preguntas frecuentes</Link></li>
        </ul>
      </section>
    </div>
  );
}
