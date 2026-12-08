import Link from 'next/link';
import { MarcaForm } from '@/components/superadmin/MarcaForm';
import { listTenantsSuper } from '@/lib/db/superadmin';
import { sesionSuper } from '@/lib/superAuth';

export default async function SuperadminPage() {
  if (!(await sesionSuper())) return null;
  const marcas = await listTenantsSuper();
  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-xl font-bold text-gray-800">Marcas</h1>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-4 py-2 font-medium">Marca</th>
                <th className="px-3 py-2 font-medium">Dominio</th>
                <th className="px-3 py-2 text-right font-medium">Proyectos</th>
                <th className="px-3 py-2 text-right font-medium">Terrenos</th>
                <th className="px-3 py-2 text-right font-medium">Usuarios</th>
                <th className="px-4 py-2 text-right font-medium">Prospectos 30 d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {marcas.map((m) => (
                <tr key={m.id} className={m.activo ? '' : 'bg-gray-50 text-gray-400'}>
                  <td className="px-4 py-2">
                    <Link href={`/superadmin/marcas/${m.id}`} className="font-medium text-gray-800 hover:underline">{m.nombre}</Link>
                    {!m.activo && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700">Suspendida</span>}
                    <p className="text-xs text-gray-400">{m.id}</p>
                  </td>
                  <td className="px-3 py-2 text-gray-600">{m.dominio ?? <span className="text-gray-400">sin dominio</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{m.proyectos}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{m.terrenos}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{m.usuarios}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{m.prospectos30}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-semibold text-gray-800">Nueva marca</h2>
        <p className="mb-4 mt-1 text-xs text-gray-500">
          Después de crearla podrás subir su logo y darle su primer admin, que carga los KMZ y agrega vendedores desde /admin.
        </p>
        <MarcaForm />
      </section>
    </div>
  );
}
