import Link from 'next/link';
import { ProyectoDetalle } from '@/components/admin/ProyectoDetalle';
import { getProyectoAdmin } from '@/lib/db/admin';
import { sesionAdmin, Uuid } from '@/lib/adminAuth';

export default async function AdminProyectoPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await sesionAdmin();
  if (!session) return null;
  const { id } = await params;
  const data = Uuid.safeParse(id).success ? await getProyectoAdmin(session.tenantId, id) : null;
  if (!data) {
    return (
      <p className="text-sm text-gray-600">
        Proyecto no encontrado. <Link href="/admin/proyectos" className="underline">Volver a proyectos</Link>
      </p>
    );
  }
  return <ProyectoDetalle key={data.proyecto.id + data.terrenos.length} proyecto={data.proyecto} terrenos={data.terrenos} />;
}
