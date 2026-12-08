import { ListaVentas } from '@/components/ventas/ListaVentas';
import { dinero } from '@/components/ventas/formato';
import { sesionAdmin } from '@/lib/adminAuth';
import { listVentas } from '@/lib/db/ventas';

export const dynamic = 'force-dynamic';

/** Todas las ventas de la marca, con un resumen por vendedor. */
export default async function AdminVentasPage() {
  const session = await sesionAdmin();
  if (!session) return null;
  const ventas = await listVentas(session.tenantId);
  const porVendedor = new Map<string, { n: number; monto: number }>();
  for (const v of ventas) {
    if (v.estado !== 'activa') continue;
    const r = porVendedor.get(v.vendedor) ?? { n: 0, monto: 0 };
    r.n++;
    r.monto += v.total;
    porVendedor.set(v.vendedor, r);
  }
  const ranking = Array.from(porVendedor.entries()).sort((a, b) => b[1].monto - a[1].monto);
  return (
    <div>
      <h1 className="text-lg font-bold text-gray-800">Ventas</h1>
      <p className="mt-1 text-xs text-gray-500">Cada venta tiene su contrato y su comprobante en PDF. Desde el detalle puedes cancelarla.</p>
      {ranking.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-4 py-2 font-medium">Vendedor</th>
                <th className="px-4 py-2 text-right font-medium">Ventas</th>
                <th className="px-4 py-2 text-right font-medium">Monto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {ranking.map(([nombre, r]) => (
                <tr key={nombre}>
                  <td className="px-4 py-2 text-gray-800">{nombre}</td>
                  <td className="px-4 py-2 text-right">{r.n}</td>
                  <td className="px-4 py-2 text-right font-medium">{dinero(r.monto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4">
        <ListaVentas ventas={ventas} hrefBase="/admin/ventas" conVendedor />
      </div>
    </div>
  );
}
