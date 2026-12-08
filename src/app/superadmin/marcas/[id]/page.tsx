import Link from 'next/link';
import { MarcaDetalle } from '@/components/superadmin/MarcaDetalle';
import { MarcaForm } from '@/components/superadmin/MarcaForm';
import { getTenantSuper } from '@/lib/db/superadmin';
import { TenantIdSchema } from '@/lib/marcas';
import { sesionSuper } from '@/lib/superAuth';

export default async function MarcaPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await sesionSuper())) return null;
  const { id } = await params;
  const t = TenantIdSchema.safeParse(id).success ? await getTenantSuper(id) : null;
  if (!t) {
    return <p className="text-sm text-gray-600">Marca no encontrada. <Link href="/superadmin" className="underline">Volver</Link></p>;
  }
  return (
    <div className="space-y-6">
      <div>
        <Link href="/superadmin" className="text-xs font-medium text-gray-500 hover:text-gray-700">← Marcas</Link>
        <h1 className="mt-1 text-xl font-bold text-gray-800">{t.nombre}</h1>
        <p className="text-xs text-gray-500">{t.dominio ? `https://${t.dominio}` : 'Sin dominio propio todavía'}</p>
      </div>
      <MarcaDetalle
        key={t.id}
        id={t.id}
        activo={t.activo}
        logoActual={t.tieneLogo ? `/api/logo/${t.id}?v=${t.logoVersion}` : t.logoUrl}
        tieneLogoSubido={t.tieneLogo}
        admins={t.admins}
      />
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 text-sm font-semibold text-gray-800">Datos de la marca</h2>
        <MarcaForm inicial={t} />
      </section>
    </div>
  );
}
