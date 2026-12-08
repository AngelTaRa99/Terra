'use client';

import { useEffect, useRef } from 'react';
import { Terreno, TerrenoEstado } from '@/types';
import { ContactForm } from './ContactForm';
import { CotizacionForm } from './CotizacionForm';
import { BotonVender } from './VentaForm';
import { ESTADO_BADGE, ESTADO_LABEL } from '@/lib/estadoStyles';
import { terrenoKey } from '@/lib/terrenoKey';
import { TERRENO_ESTADOS } from '@/types';

interface TerrainSidebarProps {
  terreno: Terreno | null;
  isLoggedIn: boolean;
  now: number;
  onClose: () => void;
  onEstadoChange?: (id: string, estado: TerrenoEstado) => void;
  visitaEndTimes?: Record<string, number>;
  /** Mensaje para el terreno abierto (p. ej. otro vendedor se adelantó). */
  aviso?: string | null;
  guardando?: boolean;
  /** La venta quedó registrada: el terreno pasa a vendido. */
  onVendido?: (proyectoId: string, idTerreno: string) => void;
}

function formatVisita(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min} min ${sec} s`;
}

export function TerrainSidebar({
  terreno,
  isLoggedIn,
  now,
  onClose,
  onEstadoChange,
  visitaEndTimes = {},
  aviso = null,
  guardando = false,
  onVendido,
}: TerrainSidebarProps) {
  const cerrarRef = useRef<HTMLButtonElement>(null);
  // onClose llega como función nueva en cada render: se guarda en una ref para
  // que el efecto solo corra al abrir otro terreno (si no, robaría el foco).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const abiertoKey = terreno ? terrenoKey(terreno.proyecto_id, terreno.id_terreno) : null;

  // Al abrir otro terreno, el foco va al botón de cerrar; Escape cierra la ficha.
  useEffect(() => {
    if (!abiertoKey) return;
    cerrarRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [abiertoKey]);

  if (!terreno) return null;
  const visitaEnd = visitaEndTimes[terrenoKey(terreno.proyecto_id, terreno.id_terreno)];

  return (
    // En celular es una hoja inferior; desde md, un panel lateral.
    <aside
      aria-label={`Terreno ${terreno.id_terreno}`}
      className="fixed inset-x-0 bottom-0 z-40 md:absolute md:inset-y-0 md:left-auto md:right-0 md:z-30"
    >
      <div className="max-h-[72vh] w-full overflow-y-auto rounded-t-2xl border border-gray-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl md:h-full md:max-h-none md:w-80 md:rounded-l-xl md:rounded-tr-none md:p-6 md:shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-gray-300 md:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold" style={{ color: 'var(--color-primary)' }}>
            {terreno.id_terreno}
          </h2>
          <button
            ref={cerrarRef}
            onClick={onClose}
            aria-label="Cerrar ficha del terreno"
            className="rounded-full p-1 text-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <span
            className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${ESTADO_BADGE[terreno.estado]}`}
          >
            {ESTADO_LABEL[terreno.estado]}
          </span>
          {terreno.estado === 'en_visita' && visitaEnd !== undefined && now > 0 && (
            <span className="text-xs font-mono text-gray-400" aria-label="Tiempo restante de la visita">
              {formatVisita(visitaEnd - now)}
            </span>
          )}
        </div>

        <div className="mt-5 space-y-3 text-sm text-gray-600">
          <div className="flex justify-between">
            <span className="font-medium">Área</span>
            <span>{terreno.area_m2.toLocaleString()} m²</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium">Perímetro</span>
            <span>{terreno.perimetro} m</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium">Precio m²</span>
            <span>${terreno.precio_metro_cuadrado.toLocaleString()}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium">Precio total</span>
            <span className="font-semibold" style={{ color: 'var(--color-primary)' }}>
              ${(terreno.area_m2 * terreno.precio_metro_cuadrado).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Medidas de los lados
          </h4>
          <ul className="space-y-1 text-sm text-gray-600">
            {terreno.medidas_lados.map((m, i) => (
              <li key={i} className="flex justify-between">
                <span>Lado {i + 1}</span>
                <span>{m} m</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Ubicación
          </h4>
          <p className="text-sm text-gray-600">
            {terreno.ubicacion[0]?.lat.toFixed(5)}, {terreno.ubicacion[0]?.lng.toFixed(5)}
          </p>
        </div>

        <hr className="my-5 border-gray-200" />

        {isLoggedIn ? (
          <div>
            <label
              htmlFor="cambiar-estado"
              className="block text-xs font-semibold uppercase tracking-wide text-gray-500"
            >
              Cambiar estado
            </label>
            <select
              id="cambiar-estado"
              value={terreno.estado}
              disabled={guardando}
              onChange={(e) =>
                onEstadoChange?.(terreno.id_terreno, e.target.value as TerrenoEstado)
              }
              className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none disabled:opacity-60"
              style={{ borderColor: 'var(--color-primary)' }}
            >
              {TERRENO_ESTADOS.map((e) => (
                <option key={e} value={e}>
                  {ESTADO_LABEL[e]}
                </option>
              ))}
            </select>
            {guardando && <p className="mt-2 text-xs text-gray-500">Guardando…</p>}
            {aviso && (
              <p role="alert" className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {aviso}
              </p>
            )}
            <BotonVender
              key={`v-${terrenoKey(terreno.proyecto_id, terreno.id_terreno)}`}
              proyectoId={terreno.proyecto_id}
              idTerreno={terreno.id_terreno}
              areaM2={terreno.area_m2}
              precioM2={terreno.precio_metro_cuadrado}
              disponible={terreno.estado !== 'vendido' && terreno.precio_metro_cuadrado > 0}
              onVendido={() => onVendido?.(terreno.proyecto_id, terreno.id_terreno)}
            />
            <CotizacionForm
              key={terrenoKey(terreno.proyecto_id, terreno.id_terreno)}
              proyectoId={terreno.proyecto_id}
              idTerreno={terreno.id_terreno}
              vendido={terreno.estado === 'vendido'}
            />
          </div>
        ) : (
          <ContactForm
            key={terrenoKey(terreno.proyecto_id, terreno.id_terreno)}
            proyectoId={terreno.proyecto_id}
            idTerreno={terreno.id_terreno}
          />
        )}
      </div>
    </aside>
  );
}
