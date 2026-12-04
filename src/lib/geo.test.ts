import { describe, expect, it } from 'vitest';
import {
  areaSquareMeters,
  centroid,
  normalizeRing,
  perimeterMeters,
  ringMetrics,
  sideLengths,
} from './geo';

// Cuadrado de ~20 m x 20 m en Monterrey (lat 25.68).
const LAT = 25.68;
const LNG = -100.31;
const dLat = 20 / 111_320;
const dLng = 20 / (111_320 * Math.cos((LAT * Math.PI) / 180));
const square = [
  { lat: LAT, lng: LNG },
  { lat: LAT, lng: LNG + dLng },
  { lat: LAT + dLat, lng: LNG + dLng },
  { lat: LAT + dLat, lng: LNG },
];
const closedSquare = [...square, square[0]];

describe('normalizeRing', () => {
  it('quita el punto de cierre repetido de un anillo KML', () => {
    expect(normalizeRing(closedSquare)).toEqual(square);
  });

  it('deja intacto un anillo abierto', () => {
    expect(normalizeRing(square)).toEqual(square);
  });

  it('elimina vértices consecutivos duplicados y coordenadas inválidas', () => {
    const dirty = [square[0], square[0], square[1], { lat: NaN, lng: 1 }, square[2], square[3], square[0]];
    expect(normalizeRing(dirty)).toEqual(square);
  });
});

describe('métricas del polígono', () => {
  it('calcula el área desde la geometría', () => {
    expect(areaSquareMeters(square)).toBeCloseTo(400, 0);
  });

  it('el área no depende del sentido de los vértices', () => {
    expect(areaSquareMeters([...square].reverse())).toBeCloseTo(areaSquareMeters(square), 6);
  });

  it('calcula perímetro y lados sin un lado de 0 m', () => {
    const m = ringMetrics(closedSquare);
    expect(m.medidas_lados).toHaveLength(4);
    expect(m.medidas_lados.every((l) => l > 0)).toBe(true);
    m.medidas_lados.forEach((l) => expect(l).toBeCloseTo(20, 0));
    expect(m.perimetro).toBeCloseTo(80, 0);
  });

  it('lados y perímetro de un anillo cerrado y uno abierto coinciden tras normalizar', () => {
    expect(sideLengths(normalizeRing(closedSquare))).toEqual(sideLengths(square));
    expect(perimeterMeters(normalizeRing(closedSquare))).toEqual(perimeterMeters(square));
  });

  it('devuelve 0 para geometrías degeneradas', () => {
    expect(areaSquareMeters(square.slice(0, 2))).toBe(0);
    expect(perimeterMeters(square.slice(0, 1))).toBe(0);
  });
});

describe('centroid', () => {
  it('cae en el centro del cuadrado aunque venga con punto de cierre', () => {
    const c = centroid(normalizeRing(closedSquare));
    expect(c.lat).toBeCloseTo(LAT + dLat / 2, 9);
    expect(c.lng).toBeCloseTo(LNG + dLng / 2, 9);
  });

  it('usa el centroide real en polígonos irregulares (no el promedio de vértices)', () => {
    // Forma de L: muchos vértices a la izquierda sesgarían un promedio simple.
    const L = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 2 },
      { lat: 1, lng: 2 },
      { lat: 1, lng: 1 },
      { lat: 2, lng: 1 },
      { lat: 2, lng: 0 },
    ];
    const c = centroid(L);
    expect(c.lng).toBeCloseTo(5 / 6, 9);
    expect(c.lat).toBeCloseTo(5 / 6, 9);
  });
});
