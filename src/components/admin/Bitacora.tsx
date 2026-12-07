'use client';

import { useState } from 'react';
import type { EventoBitacora } from '@/lib/db/admin';
import { ESTADO_LABEL } from '@/lib/estadoStyles';
import { pedir } from '@/lib/pedir';

interface Props {
  inicial: EventoBitacora[];
  proyectos: { id: string; nombre: string }[];
  usuarios: { id: string; nombre: string }[];
}

const PAGINA = 100;
const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

function descargarCsv(eventos: EventoBitacora[]) {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const filas = eventos.map((e) =>
    [e.fecha, e.proyecto, e.clave, e.anterior ?? '', e.nuevo, e.usuario ?? 'Automático'].map(esc).join(',')
  );
  const blob = new Blob([['fecha,proyecto,terreno,antes,despues,usuario', ...filas].join('\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'bitacora.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Quién cambió qué terreno y cuándo, con filtros y paginación. */
export function Bitacora({ inicial, proyectos, usuarios }: Props) {
  const [eventos, setEventos] = useState(inicial);
  const [proyecto, setProyecto] = useState('');
  const [usuario, setUsuario] = useState('');
  const [hayMas, setHayMas] = useState(inicial.length === PAGINA);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = async (opts: { proyecto: string; usuario: string; antes?: number }) => {
    setCargando(true);
    const q = new URLSearchParams({ limite: String(PAGINA) });
    if (opts.proyecto) q.set('proyecto', opts.proyecto);
    if (opts.usuario) q.set('usuario', opts.usuario);
    if (opts.antes) q.set('antes', String(opts.antes));
    const r = await pedir<EventoBitacora[]>(`/api/admin/bitacora?${q}`);
    setCargando(false);
    if (!r.ok) return setError(r.error);
    setError(null);
    setEventos((prev) => (opts.antes ? [...prev, ...r.data] : r.data));
    setHayMas(r.data.length === PAGINA);
  };

  const filtrar = (p: string, u: string) => {
    setProyecto(p);
    setUsuario(u);
    void cargar({ proyecto: p, usuario: u });
  };

  const selectCls = 'rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-700';

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Bitácora</h1>
          <p className="text-xs text-gray-500">Cada cambio de estado de un terreno, incluidas las visitas que vencen solas.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Proyecto" value={proyecto} onChange={(e) => filtrar(e.target.value, usuario)} className={selectCls}>
            <option value="">Todos los proyectos</option>
            {proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          <select aria-label="Usuario" value={usuario} onChange={(e) => filtrar(proyecto, e.target.value)} className={selectCls}>
            <option value="">Todos los usuarios</option>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </select>
          <button
            onClick={() => descargarCsv(eventos)}
            disabled={eventos.length === 0}
            className="rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-gray-400 disabled:opacity-50"
          >
            Descargar CSV
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      <div className="mt-4 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-4 py-2 font-medium">Fecha</th>
              <th className="px-3 py-2 font-medium">Terreno</th>
              <th className="px-3 py-2 font-medium">Cambio</th>
              <th className="px-4 py-2 font-medium">Quién</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {eventos.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-500">Sin cambios registrados.</td></tr>
            )}
            {eventos.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap px-4 py-2 text-gray-600" suppressHydrationWarning>{fecha.format(new Date(e.fecha))}</td>
                <td className="px-3 py-2"><span className="font-medium text-gray-800">{e.clave}</span> <span className="text-xs text-gray-500">{e.proyecto}</span></td>
                <td className="px-3 py-2 text-gray-700">{e.anterior ? ESTADO_LABEL[e.anterior] : '—'} → <span className="font-medium">{ESTADO_LABEL[e.nuevo]}</span></td>
                <td className="px-4 py-2 text-gray-700">{e.usuario ?? <span className="text-gray-400">Venció la visita</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hayMas && (
        <div className="mt-4 text-center">
          <button
            onClick={() => void cargar({ proyecto, usuario, antes: eventos[eventos.length - 1]?.id })}
            disabled={cargando}
            className="rounded-full border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-600 hover:border-gray-400 disabled:opacity-50"
          >
            {cargando ? 'Cargando…' : 'Ver más'}
          </button>
        </div>
      )}
    </div>
  );
}
