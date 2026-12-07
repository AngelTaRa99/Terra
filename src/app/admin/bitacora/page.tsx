import { Bitacora } from '@/components/admin/Bitacora';
import { getBitacora, listProyectosAdmin, listUsuariosAdmin } from '@/lib/db/admin';
import { sesionAdmin } from '@/lib/adminAuth';

export default async function AdminBitacoraPage() {
  const session = await sesionAdmin();
  if (!session) return null;
  const [eventos, proyectos, usuarios] = await Promise.all([
    getBitacora({ tenantId: session.tenantId, limite: 100 }),
    listProyectosAdmin(session.tenantId),
    listUsuariosAdmin(session.tenantId),
  ]);
  return (
    <Bitacora
      inicial={eventos}
      proyectos={proyectos.map((p) => ({ id: p.id, nombre: p.nombre }))}
      usuarios={usuarios.map((u) => ({ id: u.id, nombre: u.nombre }))}
    />
  );
}
