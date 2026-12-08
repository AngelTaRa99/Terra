import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { DetalleVenta } from '@/components/ventas/DetalleVenta';
import { getVenta } from '@/lib/db/ventas';
import { getValidSession } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Detalle de venta', robots: { index: false } };

/** Detalle de una venta: la ve quien la hizo o un admin de la marca. */
export default async function VentaPage({ params }: { params: Promise<{ folio: string }> }) {
  const session = await getValidSession();
  if (!session) {
    return (
      <main className="mx-auto max-w-sm px-6 py-16 text-sm text-gray-600">
        <Link href="/" className="text-xs font-medium text-gray-500">← Volver</Link>
        <p className="mt-3">Entra con tu cuenta para ver esta venta.</p>
      </main>
    );
  }
  const folio = Number((await params).folio);
  const venta = Number.isSafeInteger(folio) && folio > 0 ? await getVenta(session.tenantId, folio) : null;
  if (!venta || (session.rol !== 'admin' && venta.vendedorId !== session.userId)) notFound();
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <DetalleVenta venta={venta} volver={{ href: '/cuenta', texto: 'Mi perfil' }} puedeCancelar={session.rol === 'admin'} />
    </main>
  );
}
