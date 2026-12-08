import { notFound } from 'next/navigation';
import { DetalleVenta } from '@/components/ventas/DetalleVenta';
import { sesionAdmin } from '@/lib/adminAuth';
import { getVenta } from '@/lib/db/ventas';

export const dynamic = 'force-dynamic';

export default async function AdminVentaPage({ params }: { params: Promise<{ folio: string }> }) {
  const session = await sesionAdmin();
  if (!session) return null;
  const folio = Number((await params).folio);
  const venta = Number.isSafeInteger(folio) && folio > 0 ? await getVenta(session.tenantId, folio) : null;
  if (!venta) notFound();
  return <DetalleVenta venta={venta} volver={{ href: '/admin/ventas', texto: 'Ventas' }} puedeCancelar />;
}
