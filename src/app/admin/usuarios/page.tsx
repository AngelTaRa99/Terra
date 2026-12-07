import { UsuariosAdmin } from '@/components/admin/UsuariosAdmin';
import { listUsuariosAdmin } from '@/lib/db/admin';
import { sesionAdmin } from '@/lib/adminAuth';

export default async function AdminUsuariosPage() {
  const session = await sesionAdmin();
  if (!session) return null;
  return <UsuariosAdmin inicial={await listUsuariosAdmin(session.tenantId)} yoId={session.userId} />;
}
