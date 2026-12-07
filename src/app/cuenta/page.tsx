import Link from 'next/link';
import type { Metadata } from 'next';
import { CambiarPassword } from '@/components/CambiarPassword';
import { getValidSession } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mi contraseña', robots: { index: false } };

export default async function CuentaPage() {
  const session = await getValidSession();
  return (
    <main className="mx-auto max-w-sm px-6 py-16">
      <Link href={session?.rol === 'admin' ? '/admin' : '/'} className="text-xs font-medium text-gray-500 hover:text-gray-700">
        ← Volver
      </Link>
      <h1 className="mt-2 text-xl font-bold text-gray-800">Mi contraseña</h1>
      {session ? (
        <>
          <p className="mt-1 text-xs text-gray-500">{session.nombre} · {session.email}</p>
          <CambiarPassword />
        </>
      ) : (
        <p className="mt-2 text-sm text-gray-600">Entra con tu cuenta para cambiar tu contraseña.</p>
      )}
    </main>
  );
}
