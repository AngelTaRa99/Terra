import { TerrenoEstado } from '@/types';

/** Paleta única de estados: cada estado debe distinguirse a simple vista. */
export const ESTADO_LABEL: Record<TerrenoEstado, string> = {
  libre: 'Libre',
  en_visita: 'En visita',
  apartado: 'Apartado',
  vendido: 'Vendido',
};

/** Relleno y borde del polígono en el mapa. */
export const ESTADO_MAP_STYLE: Record<TerrenoEstado, { fill: string; stroke: string }> = {
  libre: { fill: 'rgba(34, 197, 94, 0.3)', stroke: '#16a34a' },
  en_visita: { fill: 'rgba(234, 179, 8, 0.3)', stroke: '#ca8a04' },
  apartado: { fill: 'rgba(251, 146, 60, 0.3)', stroke: '#ea580c' },
  vendido: { fill: 'rgba(100, 116, 139, 0.45)', stroke: '#475569' },
};

/** Punto central para los estados no disponibles. */
export const ESTADO_MARKER: Partial<Record<TerrenoEstado, string>> = {
  apartado: '#ea580c',
  vendido: '#475569',
};

/** Clases de la etiqueta de estado en la ficha. */
export const ESTADO_BADGE: Record<TerrenoEstado, string> = {
  libre: 'bg-green-100 text-green-800',
  en_visita: 'bg-yellow-100 text-yellow-800',
  apartado: 'bg-orange-100 text-orange-800',
  vendido: 'bg-slate-200 text-slate-800',
};

/** Muestra de color de la leyenda. */
export const ESTADO_LEGEND: Record<TerrenoEstado, string> = {
  libre: 'bg-green-500/30 border border-green-600',
  en_visita: 'bg-yellow-500/30 border border-yellow-600',
  apartado: 'bg-orange-500/30 border border-orange-600',
  vendido: 'bg-slate-500/45 border border-slate-600',
};
