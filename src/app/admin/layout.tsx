import Link from 'next/link';
import type { Metadata } from 'next';
import { AdminNav } from '@/components/admin/AdminNav';
import { getValidSession } from '@/lib/session';
import { getRequestTenant } from '@/lib/tenant/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Panel de administración', robots: { index: false } };

/** Todo /admin exige una sesión de admin vigente; las rutas /api/admin lo vuelven a validar. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [session, tenant] = await Promise.all([getValidSession(), getRequestTenant()]);
  if (!session || session.rol !== 'admin') {
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-lg font-bold text-gray-800">Panel de administración</h1>
        <p className="mt-2 text-sm text-gray-600">
          {session ? 'Tu cuenta no es de administrador.' : 'Entra con tu cuenta de administrador para continuar.'}
        </p>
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
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-xs font-medium text-gray-500 hover:text-gray-700">
            ← Volver al mapa
          </Link>
          <p className="mt-1 text-lg font-bold text-gray-800">{tenant?.nombre ?? 'Panel'}</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-600">
          <span>{session.nombre}</span>
          <Link href="/cuenta" className="rounded-full border border-gray-300 bg-white px-3 py-1.5 hover:border-gray-400">
            Mi contraseña
          </Link>
        </div>
      </header>
      <div className="mt-4">
        <AdminNav />
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}
