'use client';

import { ESTADO_LABEL, ESTADO_MAP_STYLE } from '@/lib/estadoStyles';
import { Coordenada, TerrenoEstado, TERRENO_ESTADOS } from '@/types';

export interface TerrenoPreview {
  clave: string;
  area_m2: number;
  precio_m2: number;
  estado: TerrenoEstado;
  ubicacion: Coordenada[];
}

export interface Comparacion {
  nuevos: string[];
  actualizados: string[];
  quitados: string[];
  conservados: { clave: string; estado: TerrenoEstado }[];
}

export interface VistaPrevia {
  terrenos: TerrenoPreview[];
  avisos: string[];
  comparacion: Comparacion;
}

const lista = (xs: string[], max = 12) => (xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} y ${xs.length - max} más`);

/** Dibujo y resumen de lo que trae el archivo antes de guardarlo. */
export function KmzPreview({ vista, existente }: { vista: VistaPrevia; existente: boolean }) {
  const { terrenos, avisos, comparacion } = vista;
  const pts = terrenos.flatMap((t) => t.ubicacion);
  const minLat = Math.min(...pts.map((p) => p.lat));
  const maxLat = Math.max(...pts.map((p) => p.lat));
  const minLng = Math.min(...pts.map((p) => p.lng));
  const maxLng = Math.max(...pts.map((p) => p.lng));
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const w = Math.max((maxLng - minLng) * k, 1e-9);
  const h = Math.max(maxLat - minLat, 1e-9);
  const W = 600;
  const H = Math.min(Math.max((W * h) / w, 160), 420);
  const escala = Math.min(W / w, H / h) * 0.94;
  const offX = (W - w * escala) / 2;
  const offY = (H - h * escala) / 2;
  const xy = (c: Coordenada) => `${(offX + (c.lng - minLng) * k * escala).toFixed(1)},${(offY + (maxLat - c.lat) * escala).toFixed(1)}`;
  const area = terrenos.reduce((s, t) => s + t.area_m2, 0);
  const conteo = TERRENO_ESTADOS.map((e) => [e, terrenos.filter((t) => t.estado === e).length] as const);

  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl border border-gray-200 bg-gray-50" role="img" aria-label={`Vista previa de ${terrenos.length} terrenos`}>
        {terrenos.map((t) => (
          <polygon key={t.clave} points={t.ubicacion.map(xy).join(' ')} fill={ESTADO_MAP_STYLE[t.estado].fill} stroke={ESTADO_MAP_STYLE[t.estado].stroke} strokeWidth={1}>
            <title>{`${t.clave} · ${t.area_m2.toLocaleString('es-MX')} m²`}</title>
          </polygon>
        ))}
      </svg>
      <p className="text-sm text-gray-700">
        <span className="font-semibold">{terrenos.length.toLocaleString('es-MX')} terrenos</span>,{' '}
        {area.toLocaleString('es-MX', { maximumFractionDigits: 0 })} m² en total.{' '}
        {!existente && conteo.filter(([, n]) => n > 0).map(([e, n]) => `${n} ${ESTADO_LABEL[e].toLowerCase()}`).join(', ')}
      </p>
      {existente && (
        <ul className="space-y-1 text-xs text-gray-600">
          <li><span className="font-semibold text-gray-800">{comparacion.actualizados.length}</span> ya existen: se actualiza su forma y se conservan su estado y su precio.</li>
          {comparacion.nuevos.length > 0 && (
            <li><span className="font-semibold text-emerald-700">{comparacion.nuevos.length} nuevos</span>: {lista(comparacion.nuevos)}.</li>
          )}
          {comparacion.quitados.length > 0 && (
            <li><span className="font-semibold text-red-700">{comparacion.quitados.length} se quitan</span> porque ya no vienen y están libres: {lista(comparacion.quitados)}.</li>
          )}
          {comparacion.conservados.length > 0 && (
            <li><span className="font-semibold text-amber-700">{comparacion.conservados.length} se conservan</span> aunque ya no vienen, porque no están libres: {lista(comparacion.conservados.map((c) => `${c.clave} (${ESTADO_LABEL[c.estado].toLowerCase()})`))}.</li>
          )}
        </ul>
      )}
      {avisos.map((a) => (
        <p key={a} className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">{a}</p>
      ))}
    </div>
  );
}
