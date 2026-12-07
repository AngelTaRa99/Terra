'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { SubirKmz } from './SubirKmz';
import type { TerrenoAdmin } from '@/lib/db/admin';
import { ESTADO_BADGE, ESTADO_LABEL } from '@/lib/estadoStyles';
import { pedir } from '@/lib/pedir';
import { FilaPrecio, leerPrecio, parsePreciosCsv, preciosACsv } from '@/lib/preciosCsv';

interface Props {
  proyecto: { id: string; slug: string; nombre: string; publicado: boolean };
  terrenos: TerrenoAdmin[];
}

const dinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
const m2 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });

interface CambioCsv extends FilaPrecio {
  anterior: number | null;
}

export function ProyectoDetalle({ proyecto, terrenos: inicial }: Props) {
  const router = useRouter();
  const [terrenos, setTerrenos] = useState(inicial);
  const [nombre, setNombre] = useState(proyecto.nombre);
  const [publicado, setPublicado] = useState(proyecto.publicado);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('');
  const [csv, setCsv] = useState<{ cambios: CambioCsv[]; noExisten: string[]; errores: string[] } | null>(null);

  const porClave = useMemo(() => new Map(terrenos.map((t) => [t.clave, t])), [terrenos]);
  const visibles = filtro ? terrenos.filter((t) => t.clave.toLowerCase().includes(filtro.toLowerCase())) : terrenos;

  const guardarProyecto = async (cambios: { nombre?: string; publicado?: boolean }) => {
    setGuardando('proyecto');
    // Optimista: el interruptor cambia al instante y se revierte si falla.
    const anterior = publicado;
    if (cambios.publicado !== undefined) setPublicado(cambios.publicado);
    const r = await pedir(`/api/admin/proyectos/${proyecto.id}`, { method: 'PATCH', json: cambios });
    setGuardando(null);
    if (!r.ok) {
      setPublicado(anterior);
      return setAviso({ tipo: 'error', texto: r.error });
    }
    setAviso({
      tipo: 'ok',
      texto: cambios.publicado === undefined ? 'Nombre guardado.' : cambios.publicado ? 'Publicado: ya aparece en el mapa.' : 'Oculto: ya no aparece en el mapa.',
    });
    router.refresh();
  };

  const aplicarPrecios = async (filas: FilaPrecio[]) => {
    const r = await pedir<{ actualizados: number; noEncontrados: string[] }>(`/api/admin/proyectos/${proyecto.id}/precios`, {
      method: 'PUT',
      json: { filas },
    });
    if (!r.ok) {
      setAviso({ tipo: 'error', texto: r.error });
      return false;
    }
    const nuevos = new Map(filas.map((f) => [f.clave, f.precio]));
    setTerrenos((ts) => ts.map((t) => (nuevos.has(t.clave) ? { ...t, precio_m2: nuevos.get(t.clave)! } : t)));
    return r.data;
  };

  const quitarBorrador = (clave: string) =>
    setBorradores((b) => {
      const n = { ...b };
      delete n[clave];
      return n;
    });

  const guardarPrecio = async (clave: string) => {
    const texto = borradores[clave];
    if (texto === undefined) return;
    const precio = leerPrecio(texto);
    if (Number.isNaN(precio) || precio < 0) return setAviso({ tipo: 'error', texto: `Precio inválido para ${clave}.` });
    if (precio === porClave.get(clave)?.precio_m2) {
      quitarBorrador(clave);
      return;
    }
    setGuardando(clave);
    const ok = await aplicarPrecios([{ clave, precio }]);
    setGuardando(null);
    if (ok) {
      quitarBorrador(clave);
      setAviso({ tipo: 'ok', texto: `Precio de ${clave} guardado.` });
    }
  };

  const leerCsv = async (f: File | null) => {
    setCsv(null);
    if (!f) return;
    if (f.size > 1024 * 1024) return setAviso({ tipo: 'error', texto: 'El CSV pesa más de 1 MB.' });
    const { filas, errores } = parsePreciosCsv(await f.text());
    const cambios = filas
      .filter((x) => porClave.has(x.clave))
      .map((x) => ({ ...x, anterior: porClave.get(x.clave)!.precio_m2 }))
      .filter((x) => x.anterior !== x.precio);
    const noExisten = filas.filter((x) => !porClave.has(x.clave)).map((x) => x.clave);
    setCsv({ cambios, noExisten, errores });
  };

  const aplicarCsv = async () => {
    if (!csv?.cambios.length) return;
    setGuardando('csv');
    const r = await aplicarPrecios(csv.cambios.map(({ clave, precio }) => ({ clave, precio })));
    setGuardando(null);
    if (r) {
      setAviso({ tipo: 'ok', texto: `${r.actualizados} precios actualizados.` });
      setCsv(null);
    }
  };

  const descargarCsv = () => {
    const texto = preciosACsv(terrenos.map((t) => ({ clave: t.clave, precio: t.precio_m2, area: t.area_m2, estado: t.estado })));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
    a.download = `precios-${proyecto.slug}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const btn = 'rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-gray-400 disabled:opacity-50';

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/proyectos" className="text-xs font-medium text-gray-500 hover:text-gray-700">← Proyectos</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <input
            aria-label="Nombre del proyecto"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            onBlur={() => nombre.trim().length >= 2 && nombre.trim() !== proyecto.nombre && void guardarProyecto({ nombre: nombre.trim() })}
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-xl font-bold text-gray-800 hover:border-gray-300 focus:border-gray-300 focus:bg-white"
          />
          <label className="flex items-center gap-2 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700">
            <input
              type="checkbox"
              checked={publicado}
              disabled={guardando === 'proyecto'}
              onChange={(e) => void guardarProyecto({ publicado: e.target.checked })}
            />
            Publicado en el mapa
          </label>
        </div>
      </div>

      {aviso && (
        <p role={aviso.tipo === 'error' ? 'alert' : 'status'} className={`rounded-md px-3 py-2 text-xs ${aviso.tipo === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
          {aviso.texto}
        </p>
      )}

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-800">Precios por m² ({terrenos.length} terrenos)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              placeholder="Buscar clave"
              aria-label="Buscar clave"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              className="w-32 rounded-full border border-gray-300 px-3 py-1.5 text-xs"
            />
            <button onClick={descargarCsv} className={btn}>Descargar CSV</button>
            <label className={`${btn} cursor-pointer`}>
              Subir CSV
              <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={(e) => { void leerCsv(e.target.files?.[0] ?? null); e.target.value = ''; }} />
            </label>
          </div>
        </div>
        <p className="mt-1 text-xs text-gray-500">
          Escribe el precio y sal del campo (o Enter) para guardarlo. El CSV lleva dos columnas: clave y precio por m²; puedes partir del que descargas.
        </p>

        {csv && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <p className="font-semibold">
              {csv.cambios.length === 0 ? 'El CSV no cambia ningún precio.' : `El CSV cambia ${csv.cambios.length} precios:`}
            </p>
            {csv.cambios.length > 0 && (
              <ul className="mt-1 max-h-40 overflow-y-auto">
                {csv.cambios.map((c) => (
                  <li key={c.clave} className="tabular-nums">
                    {c.clave}: {dinero.format(c.anterior ?? 0)} → <span className="font-semibold">{dinero.format(c.precio)}</span>
                  </li>
                ))}
              </ul>
            )}
            {csv.noExisten.length > 0 && <p className="mt-1">No existen en este proyecto y se ignoran: {csv.noExisten.slice(0, 10).join(', ')}{csv.noExisten.length > 10 ? '…' : ''}</p>}
            {csv.errores.slice(0, 5).map((e) => <p key={e} className="mt-1 text-red-700">{e}</p>)}
            <div className="mt-2 flex gap-2">
              <button onClick={() => void aplicarCsv()} disabled={!csv.cambios.length || guardando === 'csv'} className="rounded-full px-4 py-1.5 font-medium text-white disabled:opacity-50" style={{ backgroundColor: 'var(--color-primary)' }}>
                {guardando === 'csv' ? 'Aplicando…' : 'Aplicar precios'}
              </button>
              <button onClick={() => setCsv(null)} className={btn}>Cancelar</button>
            </div>
          </div>
        )}

        <div className="mt-3 max-h-[32rem] overflow-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="sticky top-0 bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-3 py-2 font-medium">Clave</th>
                <th className="px-3 py-2 text-right font-medium">Área m²</th>
                <th className="px-3 py-2 font-medium">Precio m²</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
                <th className="px-3 py-2 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visibles.map((t) => {
                const borrador = borradores[t.clave];
                const precioVista = borrador !== undefined ? leerPrecio(borrador) : t.precio_m2;
                return (
                  <tr key={t.clave}>
                    <td className="px-3 py-1.5 font-medium text-gray-800">{t.clave}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-gray-600">{m2.format(t.area_m2)}</td>
                    <td className="px-3 py-1.5">
                      <input
                        inputMode="decimal"
                        aria-label={`Precio por m² de ${t.clave}`}
                        value={borrador ?? String(t.precio_m2)}
                        disabled={guardando === t.clave}
                        onChange={(e) => setBorradores((b) => ({ ...b, [t.clave]: e.target.value }))}
                        onBlur={() => void guardarPrecio(t.clave)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                        className={`w-28 rounded-md border px-2 py-1 text-right tabular-nums ${borrador !== undefined ? 'border-amber-400' : 'border-gray-200'}`}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-gray-700">
                      {Number.isNaN(precioVista) ? '—' : dinero.format(precioVista * t.area_m2)}
                    </td>
                    <td className="px-3 py-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ESTADO_BADGE[t.estado]}`}>{ESTADO_LABEL[t.estado]}</span>
                      {t.responsable && t.estado !== 'libre' && <span className="ml-1 text-[11px] text-gray-500">{t.responsable}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-semibold text-gray-800">Actualizar con un KMZ nuevo</h2>
        <p className="mb-3 mt-1 text-xs text-gray-500">
          Úsalo si cambió el trazo o se agregaron terrenos. Los que siguen conservan su estado y su precio; los que ya no
          vienen solo se quitan si están libres. Verás qué cambia antes de aplicarlo.
        </p>
        <SubirKmz proyectoId={proyecto.id} />
      </section>
    </div>
  );
}
