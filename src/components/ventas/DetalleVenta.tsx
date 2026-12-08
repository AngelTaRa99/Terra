import Link from 'next/link';
import type { Venta } from '@/lib/db/ventas';
import { calendarioPagos, FORMA_PAGO_TXT } from '@/lib/ventas';
import { CancelarVenta } from './CancelarVenta';
import { dinero, fecha, folio } from './formato';

function Bloque({ titulo, filas }: { titulo: string; filas: [string, string | null | undefined][] }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{titulo}</h2>
      <dl className="mt-2 space-y-1.5 text-sm">
        {filas.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-gray-500">{k}</dt>
            <dd className="text-right text-gray-800">{v || '-'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Todos los datos de una venta, sus PDF y, para el admin, la cancelación. */
export function DetalleVenta({ venta: v, volver, puedeCancelar }: { venta: Venta; volver: { href: string; texto: string }; puedeCancelar: boolean }) {
  const pagos = calendarioPagos(v.plan, v.fecha);
  const p = v.plan;
  return (
    <div>
      <Link href={volver.href} className="text-xs font-medium text-gray-500 hover:text-gray-700">
        ← {volver.texto}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold text-gray-800">
          Venta {v.clave} <span className="font-normal text-gray-500">· folio {folio(v.folio)}</span>
        </h1>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            v.estado === 'activa' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
          }`}
        >
          {v.estado === 'activa' ? 'Activa' : 'Cancelada'}
        </span>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {v.terreno.proyecto} · {fecha(v.fecha)} · vendió {v.vendedor.nombre}
      </p>
      {v.cancelacion && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          Cancelada el {fecha(v.cancelacion.fecha)}
          {v.cancelacion.por && <> por {v.cancelacion.por}</>}
          {v.cancelacion.motivo && <>: {v.cancelacion.motivo}</>}
        </p>
      )}

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <a
          href={`/api/ventas/${v.folio}/contrato`}
          target="_blank"
          rel="noopener"
          className="rounded-lg px-4 py-3 text-center text-sm font-medium text-white hover:opacity-90"
          style={{ backgroundColor: 'var(--color-primary)' }}
        >
          Contrato de venta (PDF)
        </a>
        <a
          href={`/api/ventas/${v.folio}/comprobante`}
          target="_blank"
          rel="noopener"
          className="rounded-lg border bg-white px-4 py-3 text-center text-sm font-medium hover:bg-gray-50"
          style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
        >
          Comprobante de venta (PDF)
        </a>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Bloque
          titulo="Comprador"
          filas={[
            ['Nombre', v.comprador.nombre],
            ['Teléfono', v.comprador.telefono],
            ['Correo', v.comprador.email],
            ['Domicilio', v.comprador.domicilio],
            ['Identificación', v.comprador.identificacion],
            ['Ocupación', v.comprador.ocupacion],
          ]}
        />
        <Bloque
          titulo="Beneficiario"
          filas={
            v.beneficiario
              ? [
                  ['Nombre', v.beneficiario.nombre],
                  ['Parentesco', v.beneficiario.parentesco],
                  ['Teléfono', v.beneficiario.telefono],
                ]
              : [['Beneficiario', 'Sin beneficiario']]
          }
        />
        <Bloque
          titulo="Terreno"
          filas={[
            ['Clave', v.terreno.clave],
            ['Proyecto', v.terreno.proyecto],
            ['Superficie', `${v.terreno.areaM2.toLocaleString('es-MX')} m²`],
            ['Precio por m²', dinero(v.terreno.precioM2)],
          ]}
        />
        <Bloque
          titulo="Pago"
          filas={[
            ['Precio total', dinero(p.total)],
            ['Forma de pago', FORMA_PAGO_TXT[v.formaPago]],
            ...(v.formaPago === 'plazos'
              ? ([
                  ['Enganche', dinero(p.enganche)],
                  ['Saldo', dinero(p.saldo)],
                  ['Mensualidades', `${p.meses} de ${dinero(p.mensualidad ?? 0)}`],
                  ['Día de pago', `${p.diaPago} de cada mes`],
                ] as [string, string][])
              : []),
          ]}
        />
      </div>
      {v.notas && (
        <section className="mt-3 rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Notas</h2>
          <p className="mt-1 whitespace-pre-line text-sm text-gray-800">{v.notas}</p>
        </section>
      )}

      {pagos.length > 0 && (
        <details className="mt-3 rounded-xl border border-gray-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold text-gray-700">Calendario de pagos ({pagos.length})</summary>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-gray-500">
              <tr>
                <th className="py-1 font-medium">No.</th>
                <th className="py-1 font-medium">Fecha</th>
                <th className="py-1 text-right font-medium">Monto</th>
                <th className="py-1 text-right font-medium">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {pagos.map((pg) => (
                <tr key={pg.numero}>
                  <td className="py-1 text-gray-500">{pg.numero}</td>
                  <td className="py-1">{fecha(pg.fecha)}</td>
                  <td className="py-1 text-right">{dinero(pg.monto)}</td>
                  <td className="py-1 text-right text-gray-500">{dinero(pg.saldoDespues)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {puedeCancelar && v.estado === 'activa' && <CancelarVenta folio={v.folio} clave={v.clave} />}
    </div>
  );
}
