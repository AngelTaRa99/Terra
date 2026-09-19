'use client';

import { Proyecto, TerrenoEstado } from '@/types';
import { useRef, useState, useCallback, memo } from 'react';

interface MapContainerProps {
  project: Proyecto | null;
  onTerrenoClick: (id: string) => void;
  selectedTerrenoId: string | null;
}

const ESTADO_STYLE: Record<TerrenoEstado, { fill: string; stroke: string }> = {
  libre: { fill: 'rgba(34, 197, 94, 0.3)', stroke: '#16a34a' },
  en_visita: { fill: 'rgba(234, 179, 8, 0.3)', stroke: '#ca8a04' },
  apartado: { fill: 'rgba(251, 146, 60, 0.3)', stroke: '#ea580c' },
  vendido: { fill: 'rgba(34, 197, 94, 0.6)', stroke: '#15803d' },
};

const SVG_W = 800;
const SVG_H = 600;
const DRAG_THRESHOLD = 3;
const PINCH_MIN_DIST = 12;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 20;

interface DragState {
  startX: number;
  startY: number;
  panStartX: number;
  panStartY: number;
  moved: boolean;
}

interface PinchState {
  distStart: number;
  zoomStart: number;
  panStartX: number;
  panStartY: number;
  midStartX: number;
  midStartY: number;
}

function centerOf(coords: { lat: number; lng: number }[]) {
  const latSum = coords.reduce((s, c) => s + c.lat, 0);
  const lngSum = coords.reduce((s, c) => s + c.lng, 0);
  return { lat: latSum / coords.length, lng: lngSum / coords.length };
}

function toPixel(
  lat: number,
  lng: number,
  center: { lat: number; lng: number },
  scale: number
) {
  return {
    x: (lng - center.lng) * scale + SVG_W / 2,
    y: (center.lat - lat) * scale + SVG_H / 2,
  };
}

export const MapContainer = memo(function MapContainer({
  project,
  onTerrenoClick,
  selectedTerrenoId,
}: MapContainerProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const pinchRef = useRef<PinchState | null>(null);

  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);

  const applyTransform = useCallback(
    (nextPan: { x: number; y: number }, nextZoom: number) => {
      panRef.current = nextPan;
      zoomRef.current = nextZoom;
      setPan(nextPan);
      setZoom(nextZoom);
    },
    []
  );

  // Mapea coordenadas de pantalla a coordenadas del viewBox, teniendo en cuenta
  // el letterboxing que produce preserveAspectRatio="xMidYMid meet".
  const getSvgPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / SVG_W, rect.height / SVG_H);
    const offsetX = (rect.width - SVG_W * scale) / 2;
    const offsetY = (rect.height - SVG_H * scale) / 2;
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }, []);

  if (!project || project.terrenos.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center" style={{ backgroundColor: 'var(--color-map-bg)' }}>
        <p className="text-gray-400">Selecciona un proyecto para visualizar el mapa</p>
      </div>
    );
  }

  const { terrenos, coordenadas_centro: center } = project;

  const allLats = terrenos.flatMap((t) => t.ubicacion.map((c) => c.lat));
  const allLngs = terrenos.flatMap((t) => t.ubicacion.map((c) => c.lng));
  const latSpan = Math.max(...allLats) - Math.min(...allLats) || 0.001;
  const lngSpan = Math.max(...allLngs) - Math.min(...allLngs) || 0.001;
  const baseScale = Math.min(SVG_W * 0.8 / lngSpan, SVG_H * 0.8 / latSpan);

  const startDrag = (clientX: number, clientY: number) => {
    const pt = getSvgPoint(clientX, clientY);
    dragRef.current = {
      startX: pt.x,
      startY: pt.y,
      panStartX: panRef.current.x,
      panStartY: panRef.current.y,
      moved: false,
    };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    startDrag(e.clientX, e.clientY);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const pt = getSvgPoint(e.clientX, e.clientY);
    const dx = pt.x - d.startX;
    const dy = pt.y - d.startY;
    if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) d.moved = true;
    if (d.moved) {
      applyTransform({ x: d.panStartX + dx, y: d.panStartY + dy }, zoomRef.current);
    }
  };

  const handleMouseUp = () => {
    // handleClickCapture se encarga de limpiar dragRef y detener propagación si hubo arrastre
  };

  const handleMouseLeave = () => {
    // Si el mouse sale del SVG sin soltar, no habrá evento click: limpiamos manualmente
    dragRef.current = null;
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (d && d.moved) e.stopPropagation();
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const pt = getSvgPoint(e.clientX, e.clientY);
    const currentZoom = zoomRef.current;
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, currentZoom * factor));
    const wx = (pt.x - panRef.current.x) / currentZoom;
    const wy = (pt.y - panRef.current.y) / currentZoom;
    applyTransform({ x: pt.x - wx * nextZoom, y: pt.y - wy * nextZoom }, nextZoom);
  };

  const getTouchDist = (touches: React.TouchList) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const getTouchMid = (touches: React.TouchList) => {
    if (touches.length < 2) return getSvgPoint(touches[0].clientX, touches[0].clientY);
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    };
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      startDrag(e.touches[0].clientX, e.touches[0].clientY);
      pinchRef.current = null;
    } else if (e.touches.length === 2) {
      dragRef.current = null;
      const mid = getTouchMid(e.touches);
      const midPt = getSvgPoint(mid.x, mid.y);
      pinchRef.current = {
        distStart: Math.max(getTouchDist(e.touches), PINCH_MIN_DIST),
        zoomStart: zoomRef.current,
        panStartX: panRef.current.x,
        panStartY: panRef.current.y,
        midStartX: midPt.x,
        midStartY: midPt.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && dragRef.current) {
      const pt = getSvgPoint(e.touches[0].clientX, e.touches[0].clientY);
      const d = dragRef.current;
      const dx = pt.x - d.startX;
      const dy = pt.y - d.startY;
      if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) d.moved = true;
      if (d.moved) {
        applyTransform({ x: d.panStartX + dx, y: d.panStartY + dy }, zoomRef.current);
      }
    } else if (e.touches.length === 2 && pinchRef.current) {
      const p = pinchRef.current;
      const mid = getTouchMid(e.touches);
      const midPt = getSvgPoint(mid.x, mid.y);
      const dist = Math.max(getTouchDist(e.touches), PINCH_MIN_DIST);
      const factor = dist / p.distStart;
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, p.zoomStart * factor));
      const anchorX = (p.midStartX - p.panStartX) / p.zoomStart;
      const anchorY = (p.midStartY - p.panStartY) / p.zoomStart;
      applyTransform(
        { x: midPt.x - anchorX * nextZoom, y: midPt.y - anchorY * nextZoom },
        nextZoom
      );
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length === 0) {
      const d = dragRef.current;
      if (d && !d.moved) {
        const el = document.elementFromPoint(
          e.changedTouches[0].clientX,
          e.changedTouches[0].clientY
        );
        const terrenoId = el?.closest('[data-terreno-id]')?.getAttribute('data-terreno-id');
        if (terrenoId) onTerrenoClick(terrenoId);
      }
      dragRef.current = null;
      pinchRef.current = null;
    } else if (e.touches.length === 1) {
      pinchRef.current = null;
      const t = e.touches[0];
      const pt = getSvgPoint(t.clientX, t.clientY);
      dragRef.current = {
        startX: pt.x,
        startY: pt.y,
        panStartX: panRef.current.x,
        panStartY: panRef.current.y,
        moved: true,
      };
    }
  };

  return (
    <div className="h-full w-full" style={{ backgroundColor: 'var(--color-map-bg)', touchAction: 'none' }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="h-full w-full select-none"
        preserveAspectRatio="xMidYMid meet"
        style={{ touchAction: 'none' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClickCapture={handleClickCapture}
      >
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {terrenos.map((t) => {
            const pts = t.ubicacion
              .map((c) => toPixel(c.lat, c.lng, center, baseScale))
              .map((p) => `${p.x},${p.y}`)
              .join(' ');
            const centerPt = centerOf(t.ubicacion);
            const pixelCenter = toPixel(centerPt.lat, centerPt.lng, center, baseScale);
            const style = ESTADO_STYLE[t.estado];
            const isSelected = t.id_terreno === selectedTerrenoId;

            return (
              <g
                key={t.id_terreno}
                data-terreno-id={t.id_terreno}
                onClick={() => onTerrenoClick(t.id_terreno)}
                className="cursor-pointer"
              >
                <title>{t.id_terreno}</title>
                <polygon
                  points={pts}
                  fill={style.fill}
                  stroke={isSelected ? '#059669' : style.stroke}
                  strokeWidth={isSelected ? 3 / zoom : 2 / zoom}
                  className="transition-all hover:opacity-80"
                />
                {(t.estado === 'vendido' || t.estado === 'apartado') && (
                  <circle
                    cx={pixelCenter.x}
                    cy={pixelCenter.y}
                    r={6 / zoom}
                    fill={t.estado === 'vendido' ? '#16a34a' : '#ea580c'}
                    stroke="#fff"
                    strokeWidth={2 / zoom}
                  />
                )}
                <text
                  x={pixelCenter.x}
                  y={pixelCenter.y - 12 / zoom}
                  textAnchor="middle"
                  className="pointer-events-none fill-gray-600"
                  style={{ fontSize: `${10 / zoom}px`, fontWeight: 500 }}
                >
                  {t.id_terreno}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
});