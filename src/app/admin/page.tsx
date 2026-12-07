import Link from 'next/link';
import { getResumen } from '@/lib/db/admin';
import { sesionAdmin } from '@/lib/adminAuth';
import { ESTADO_LABEL } from '@/lib/estadoStyles';
import { LEAD_ESTADO_LABEL, LEAD_ESTADOS } from '@/types/lead';
import { TERRENO_ESTADOS } from '@/types';

const num = new Intl.NumberFormat('es-MX');
const dinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

const PUNTO: Record<string, string> = {
  libre: 'bg-green-500',
  en_visita: 'bg-yellow-500',
  apartado: 'bg-orange-500',
  vendido: 'bg-slate-500',
};

export default async function AdminResumenPage() {
  const session = await sesionAdmin();
  if (!session) return null;
  const r = await getResumen(session.tenantId);

  const totales = Object.fromEntries(
    TERRENO_ESTADOS.map((e) => [
      e,
      r.proyectos.reduce(
        (acc, p) => ({ terrenos: acc.terrenos + p.estados[e].terrenos, valor: acc.valor + p.estados[e].valor }),
        { terrenos: 0, valor: 0 }
      ),
    ])
  ) as Record<(typeof TERRENO_ESTADOS)[number], { terrenos: number; valor: number }>;
  const totalTerrenos = TERRENO_ESTADOS.reduce((s, e) => s + totales[e].terrenos, 0);

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-xl font-bold text-gray-800">Resumen del inventario</h1>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {TERRENO_ESTADOS.map((e) => (
            <div key={e} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="flex items-center gap-2 text-xs font-medium text-gray-500">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${PUNTO[e]}`} />
                {ESTADO_LABEL[e]}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-gray-800">{num.format(totales[e].terrenos)}</p>
              <p className="text-xs tabular-nums text-gray-500">{dinero.format(totales[e].valor)}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-500">
          {num.format(totalTerrenos)} terrenos en {r.proyectos.length} proyectos. El valor es área × precio por m².
        </p>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-gray-800">Por proyecto</h2>
        {r.proyectos.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-gray-300 bg-white/60 px-4 py-8 text-center text-sm text-gray-500">
            Aún no hay proyectos. <Link href="/admin/proyectos" className="underline">Sube tu primer KMZ</Link>.
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Proyecto</th>
                  {TERRENO_ESTADOS.map((e) => (
                    <th key={e} className="px-3 py-2 text-right font-medium">{ESTADO_LABEL[e]}</th>
                  ))}
                  <th className="px-4 py-2 text-right font-medium">Valor vendido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {r.proyectos.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2">
                      <Link href={`/admin/proyectos/${p.id}`} className="font-medium text-gray-800 hover:underline">
                        {p.nombre}
                      </Link>
                      {!p.publicado && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500">Oculto</span>}
                    </td>
                    {TERRENO_ESTADOS.map((e) => (
                      <td key={e} className="px-3 py-2 text-right tabular-nums text-gray-700">{num.format(p.estados[e].terrenos)}</td>
                    ))}
                    <td className="px-4 py-2 text-right tabular-nums text-gray-700">{dinero.format(p.estados.vendido.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-800">Prospectos</h2>
          <p className="mt-1 text-xs text-gray-500">{num.format(r.prospectos.ultimos30Dias)} en los últimos 30 días</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {LEAD_ESTADOS.map((e) => (
              <div key={e} className="flex justify-between rounded-lg bg-gray-50 px-3 py-2">
                <dt className="text-gray-600">{LEAD_ESTADO_LABEL[e]}</dt>
                <dd className="font-semibold tabular-nums text-gray-800">{num.format(r.prospectos.porEstado[e] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-800">Prospectos por vendedor</h2>
          {r.prospectos.porVendedor.length === 0 ? (
            <p className="mt-3 text-sm text-gray-500">Sin prospectos todavía.</p>
          ) : (
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-gray-500">
                <tr>
                  <th className="py-1 font-medium">Vendedor</th>
                  <th className="py-1 text-right font-medium">Abiertos</th>
                  <th className="py-1 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {r.prospectos.porVendedor.map((v) => (
                  <tr key={v.nombre ?? '—'} className="border-t border-gray-100">
                    <td className="py-1.5 text-gray-700">{v.nombre ?? 'Sin asignar'}</td>
                    <td className="py-1.5 text-right tabular-nums">{v.abiertos}</td>
                    <td className="py-1.5 text-right tabular-nums">{v.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
