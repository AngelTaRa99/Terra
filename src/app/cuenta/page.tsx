import Link from 'next/link';
import type { Metadata } from 'next';
import { CambiarPassword } from '@/components/CambiarPassword';
import { ListaVentas } from '@/components/ventas/ListaVentas';
import { listVentas } from '@/lib/db/ventas';
import { getValidSession } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mi perfil', robots: { index: false } };

/** Perfil del vendedor o admin: sus ventas con su detalle y el cambio de contraseña. */
export default async function CuentaPage() {
  const session = await getValidSession();
  if (!session) {
    return (
      <main className="mx-auto max-w-sm px-6 py-16">
        <Link href="/" className="text-xs font-medium text-gray-500 hover:text-gray-700">
          ← Volver
        </Link>
        <h1 className="mt-2 text-xl font-bold text-gray-800">Mi perfil</h1>
        <p className="mt-2 text-sm text-gray-600">Entra con tu cuenta para ver tu perfil.</p>
      </main>
    );
  }
  const ventas = await listVentas(session.tenantId, { vendedorId: session.userId });
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <Link href={session.rol === 'admin' ? '/admin' : '/'} className="text-xs font-medium text-gray-500 hover:text-gray-700">
        ← Volver
      </Link>
      <h1 className="mt-2 text-xl font-bold text-gray-800">Mi perfil</h1>
      <p className="mt-1 text-xs text-gray-500">
        {session.nombre} · {session.email} · {session.rol === 'admin' ? 'Administrador' : 'Vendedor'}
      </p>

      <h2 className="mt-6 text-sm font-semibold text-gray-700">Mis ventas</h2>
      <div className="mt-2">
        <ListaVentas ventas={ventas} hrefBase="/cuenta/ventas" />
      </div>

      <h2 className="mt-10 text-sm font-semibold text-gray-700">Mi contraseña</h2>
      <div className="max-w-sm">
        <CambiarPassword />
      </div>
    </main>
  );
}
