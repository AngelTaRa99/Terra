import { Coordenada } from '@/types';

const METERS_PER_DEG_LAT = 111_320;
const EPSILON_DEG = 1e-9;

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function samePoint(a: Coordenada, b: Coordenada): boolean {
  return Math.abs(a.lat - b.lat) < EPSILON_DEG && Math.abs(a.lng - b.lng) < EPSILON_DEG;
}

/**
 * KML cierra cada LinearRing repitiendo el primer punto al final.
 * Internamente trabajamos con el anillo abierto (sin punto de cierre) para no
 * generar un lado de 0 m ni sesgar el centro del polígono.
 */
export function normalizeRing(coords: Coordenada[]): Coordenada[] {
  const valid = coords.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
  const ring: Coordenada[] = [];
  for (const c of valid) {
    if (ring.length === 0 || !samePoint(ring[ring.length - 1], c)) ring.push(c);
  }
  while (ring.length > 1 && samePoint(ring[0], ring[ring.length - 1])) ring.pop();
  return ring;
}

/** Proyección equirectangular local (metros) centrada en la latitud media del anillo. */
function toLocalMeters(ring: Coordenada[]): { x: number; y: number }[] {
  const lat0 = ring.reduce((s, c) => s + c.lat, 0) / ring.length;
  const k = Math.cos((lat0 * Math.PI) / 180) * METERS_PER_DEG_LAT;
  return ring.map((c) => ({ x: c.lng * k, y: c.lat * METERS_PER_DEG_LAT }));
}

export function distanceMeters(a: Coordenada, b: Coordenada): number {
  const dlat = (a.lat - b.lat) * METERS_PER_DEG_LAT;
  const dlng =
    (a.lng - b.lng) * METERS_PER_DEG_LAT * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.sqrt(dlat * dlat + dlng * dlng);
}

/** Longitud de cada lado del anillo abierto, incluyendo el lado que lo cierra. */
export function sideLengths(ring: Coordenada[]): number[] {
  if (ring.length < 2) return [];
  return ring.map((c, i) => round1(distanceMeters(c, ring[(i + 1) % ring.length])));
}

export function perimeterMeters(ring: Coordenada[]): number {
  if (ring.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) total += distanceMeters(ring[i], ring[(i + 1) % ring.length]);
  return round1(total);
}

/** Área en m² (fórmula del trapecio / shoelace sobre la proyección local). */
export function areaSquareMeters(ring: Coordenada[]): number {
  if (ring.length < 3) return 0;
  const pts = toLocalMeters(ring);
  let twice = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return round2(Math.abs(twice) / 2);
}

/** Centroide del polígono (para colocar la etiqueta); cae al promedio si el área es ~0. */
export function centroid(ring: Coordenada[]): Coordenada {
  if (ring.length === 0) return { lat: 0, lng: 0 };
  const mean = {
    lat: ring.reduce((s, c) => s + c.lat, 0) / ring.length,
    lng: ring.reduce((s, c) => s + c.lng, 0) / ring.length,
  };
  if (ring.length < 3) return mean;
  // Coordenadas relativas al promedio para evitar pérdida de precisión.
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const x0 = p.lng - mean.lng;
    const y0 = p.lat - mean.lat;
    const x1 = q.lng - mean.lng;
    const y1 = q.lat - mean.lat;
    const cross = x0 * y1 - x1 * y0;
    a2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(a2) < 1e-18) return mean;
  return { lat: mean.lat + cy / (3 * a2), lng: mean.lng + cx / (3 * a2) };
}

export interface RingMetrics {
  ubicacion: Coordenada[];
  area_m2: number;
  perimetro: number;
  medidas_lados: number[];
}

export function ringMetrics(coords: Coordenada[]): RingMetrics {
  const ubicacion = normalizeRing(coords);
  return {
    ubicacion,
    area_m2: areaSquareMeters(ubicacion),
    perimetro: perimeterMeters(ubicacion),
    medidas_lados: sideLengths(ubicacion),
  };
}
