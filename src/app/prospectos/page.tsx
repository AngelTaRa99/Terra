import Link from 'next/link';
import type { Metadata } from 'next';
import { BandejaProspectos } from '@/components/BandejaProspectos';
import { listLeads, listVendedores } from '@/lib/db/leads';
import { getValidSession } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Prospectos', robots: { index: false } };

export default async function ProspectosPage() {
  const session = await getValidSession();
  if (!session) {
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-lg font-bold text-gray-800">Prospectos</h1>
        <p className="mt-2 text-sm text-gray-600">Entra con tu cuenta de vendedor para ver tus prospectos.</p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-full px-5 py-2.5 text-sm font-medium text-white hover:opacity-90"
          style={{ backgroundColor: 'var(--color-primary)' }}
        >
          Ir al mapa
        </Link>
      </main>
    );
  }
  const esAdmin = session.rol === 'admin';
  const [bandeja, vendedores] = await Promise.all([
    listLeads({ tenantId: session.tenantId, usuarioId: session.userId, esAdmin }),
    esAdmin ? listVendedores(session.tenantId) : Promise.resolve(undefined),
  ]);
  return (
    <BandejaProspectos
      inicial={{ ...bandeja, ...(vendedores ? { vendedores } : {}) }}
      usuario={{ id: session.userId, nombre: session.nombre, rol: session.rol }}
    />
  );
}
