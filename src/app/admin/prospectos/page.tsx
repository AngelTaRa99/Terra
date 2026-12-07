import { BandejaProspectos } from '@/components/BandejaProspectos';
import { listLeads, listVendedores } from '@/lib/db/leads';
import { sesionAdmin } from '@/lib/adminAuth';

export default async function AdminProspectosPage() {
  const session = await sesionAdmin();
  if (!session) return null;
  const [bandeja, vendedores] = await Promise.all([
    listLeads({ tenantId: session.tenantId, usuarioId: session.userId, esAdmin: true }),
    listVendedores(session.tenantId),
  ]);
  return (
    <BandejaProspectos
      embebido
      inicial={{ ...bandeja, vendedores }}
      usuario={{ id: session.userId, nombre: session.nombre, rol: session.rol }}
    />
  );
}
