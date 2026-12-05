import { MapApp } from '@/components/MapApp';
import { getRequestTenant } from '@/lib/tenant/server';
import { getInventario } from '@/lib/db/repo';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const tenant = await getRequestTenant();
  const inventario = tenant
    ? await getInventario(tenant.id)
    : { proyectos: [], serverNow: new Date().toISOString() };
  return <MapApp initialInventario={inventario} />;
}
