import { MapApp } from '@/components/MapApp';
import { getRequestTenant } from '@/lib/tenant/server';
import { listProyectosPublicados } from '@/lib/db/repo';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const tenant = await getRequestTenant();
  const proyectos = tenant ? await listProyectosPublicados(tenant.id) : [];
  return (
    <MapApp
      initialProjects={proyectos}
      visitaTimeoutMin={tenant?.visitaTimeoutMin ?? 30}
    />
  );
}
