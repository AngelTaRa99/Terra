import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginSuper, SalirSuper } from '@/components/superadmin/SesionSuper';
import { sesionSuper } from '@/lib/superAuth';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Terra · Superadmin', robots: { index: false } };

export default async function SuperLayout({ children }: { children: React.ReactNode }) {
  const session = await sesionSuper();
  if (!session) return <LoginSuper />;
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/superadmin" className="text-lg font-bold text-gray-800">
          Terra <span className="font-normal text-gray-500">· Superadmin</span>
        </Link>
        <div className="flex items-center gap-3 text-xs text-gray-600">
          <span>{session.nombre}</span>
          <Link href="/superadmin/cuenta" className="rounded-full border border-gray-300 bg-white px-3 py-1.5 hover:border-gray-400">
            Mi contraseña
          </Link>
          <SalirSuper />
        </div>
      </header>
      <div className="mt-6">{children}</div>
    </div>
  );
}
