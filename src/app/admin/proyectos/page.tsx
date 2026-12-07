import Link from 'next/link';
import { SubirKmz } from '@/components/admin/SubirKmz';
import { listProyectosAdmin } from '@/lib/db/admin';
import { sesionAdmin } from '@/lib/adminAuth';
import { ESTADO_LABEL } from '@/lib/estadoStyles';
import { TERRENO_ESTADOS } from '@/types';

export default async function AdminProyectosPage() {
  const session = await sesionAdmin();
  if (!session) return null;
  const proyectos = await listProyectosAdmin(session.tenantId);
  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-xl font-bold text-gray-800">Proyectos</h1>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {proyectos.length === 0 && (
            <li className="rounded-2xl border border-dashed border-gray-300 bg-white/60 px-4 py-8 text-center text-sm text-gray-500 sm:col-span-2">
              Aún no hay proyectos. Sube un KMZ abajo.
            </li>
          )}
          {proyectos.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/proyectos/${p.id}`} className="block rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-gray-800">{p.nombre}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${p.publicado ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
                    {p.publicado ? 'Publicado' : 'Oculto'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {p.total} terrenos · {TERRENO_ESTADOS.filter((e) => p.porEstado[e] > 0).map((e) => `${p.porEstado[e]} ${ESTADO_LABEL[e].toLowerCase()}`).join(' · ')}
                </p>
                <p className="mt-2 text-xs font-medium" style={{ color: 'var(--color-primary)' }}>Precios y detalles →</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-semibold text-gray-800">Nuevo proyecto desde KMZ</h2>
        <p className="mb-3 mt-1 text-xs text-gray-500">
          Cada terreno debe ser un polígono cuyo nombre sea su clave (p. ej. ALT-001). Si la descripción dice
          &quot;Vendido&quot;, &quot;Apartado&quot; o trae un precio como &quot;$850/m²&quot;, se toma también. Antes de guardar verás una vista previa.
        </p>
        <SubirKmz />
      </section>
    </div>
  );
}
