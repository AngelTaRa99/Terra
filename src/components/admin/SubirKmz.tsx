'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { KmzPreview, VistaPrevia } from './KmzPreview';
import { pedir } from '@/lib/pedir';

interface Props {
  /** Sin proyectoId crea un proyecto nuevo; con él, actualiza ese proyecto. */
  proyectoId?: string;
}

const MAX_BYTES = 4 * 1024 * 1024;

/** Subir KMZ/KML en dos pasos: vista previa (no guarda nada) y confirmar. */
export function SubirKmz({ proyectoId }: Props) {
  const router = useRouter();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [nombre, setNombre] = useState('');
  const [publicar, setPublicar] = useState(false);
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const [estado, setEstado] = useState<'listo' | 'leyendo' | 'guardando'>('listo');
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  const elegir = async (f: File | null) => {
    setArchivo(f);
    setVista(null);
    setError(null);
    setHecho(null);
    if (!f) return;
    if (f.size > MAX_BYTES) return setError('El archivo pesa más de 4 MB. Quita imágenes o capas que no sean los terrenos.');
    if (!proyectoId && !nombre) setNombre(f.name.replace(/\.(kmz|kml)$/i, '').replace(/[_-]+/g, ' ').trim());
    const fd = new FormData();
    fd.set('archivo', f);
    if (proyectoId) fd.set('proyecto_id', proyectoId);
    setEstado('leyendo');
    const r = await pedir<VistaPrevia>('/api/admin/kmz', { method: 'POST', body: fd });
    setEstado('listo');
    if (r.ok) setVista(r.data);
    else setError(r.error);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!archivo || !vista) return;
    const fd = new FormData();
    fd.set('archivo', archivo);
    setEstado('guardando');
    if (proyectoId) {
      const r = await pedir<{ comparacion: VistaPrevia['comparacion'] }>(`/api/admin/proyectos/${proyectoId}/kmz`, { method: 'POST', body: fd });
      setEstado('listo');
      if (!r.ok) return setError(r.error);
      const c = r.data.comparacion;
      setHecho(`Listo: ${c.actualizados.length} actualizados, ${c.nuevos.length} nuevos, ${c.quitados.length} quitados.`);
      setVista(null);
      setArchivo(null);
      router.refresh();
    } else {
      fd.set('nombre', nombre);
      fd.set('publicar', String(publicar));
      const r = await pedir<{ id: string }>('/api/admin/proyectos', { method: 'POST', body: fd });
      setEstado('listo');
      if (!r.ok) return setError(r.error);
      router.push(`/admin/proyectos/${r.data.id}`);
      router.refresh();
    }
  };

  return (
    <form onSubmit={guardar} className="space-y-3">
      <label className="block">
        <span className="text-xs font-medium text-gray-600">Archivo KMZ o KML (Google Earth), hasta 4 MB</span>
        <input
          type="file"
          accept=".kmz,.kml,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml"
          onChange={(e) => void elegir(e.target.files?.[0] ?? null)}
          className="mt-1 block w-full text-sm text-gray-700 file:mr-3 file:rounded-full file:border-0 file:bg-gray-100 file:px-4 file:py-2 file:text-xs file:font-medium file:text-gray-700 hover:file:bg-gray-200"
        />
      </label>
      {estado === 'leyendo' && <p className="text-xs text-gray-500">Leyendo el archivo…</p>}
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {hecho && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{hecho}</p>}
      {vista && (
        <>
          <KmzPreview vista={vista} existente={!!proyectoId} />
          {!proyectoId && (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block">
                <span className="text-xs font-medium text-gray-600">Nombre del proyecto</span>
                <input
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  required
                  minLength={2}
                  maxLength={255}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
                <input type="checkbox" checked={publicar} onChange={(e) => setPublicar(e.target.checked)} />
                Publicar en el mapa ya
              </label>
            </div>
          )}
          <button
            type="submit"
            disabled={estado !== 'listo'}
            className="rounded-full px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--color-primary)' }}
          >
            {estado === 'guardando' ? 'Guardando…' : proyectoId ? 'Aplicar cambios' : 'Crear proyecto'}
          </button>
        </>
      )}
    </form>
  );
}
