import Link from 'next/link';
import type { VentaResumen } from '@/lib/db/ventas';
import { dinero, fecha, folio } from './formato';

/** Resumen y lista de ventas; en celular se ve como tarjetas. */
export function ListaVentas({ ventas, hrefBase, conVendedor = false }: { ventas: VentaResumen[]; hrefBase: string; conVendedor?: boolean }) {
  const activas = ventas.filter((v) => v.estado === 'activa');
  const monto = activas.reduce((s, v) => s + v.total, 0);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs text-gray-500">Ventas activas</p>
          <p className="mt-1 text-2xl font-bold text-gray-800">{activas.length}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs text-gray-500">Monto vendido</p>
          <p className="mt-1 text-lg font-bold sm:text-2xl" style={{ color: 'var(--color-primary)' }}>
            {dinero(monto)}
          </p>
        </div>
      </div>
      {ventas.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
          Todavía no hay ventas. Abre un terreno en el mapa y usa el botón Vender.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
          {ventas.map((v) => (
            <li key={v.folio}>
              <Link href={`${hrefBase}/${v.folio}`} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                    <span className="whitespace-nowrap">{v.clave}</span>
                    {v.estado === 'cancelada' && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">Cancelada</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {v.proyecto} · {v.comprador}
                  </p>
                  <p className="truncate text-xs text-gray-400">
                    {conVendedor && <>Vendió {v.vendedor} · </>}
                    {fecha(v.fecha)} · folio {folio(v.folio)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`text-sm font-semibold ${v.estado === 'cancelada' ? 'text-gray-400 line-through' : 'text-gray-800'}`}>
                    {dinero(v.total)}
                  </p>
                  <p className="text-xs text-gray-500">
                    {v.formaPago === 'contado' ? 'Contado' : `${v.meses} × ${dinero(v.mensualidad ?? 0)}`}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
