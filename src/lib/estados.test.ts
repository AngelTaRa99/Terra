// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { TERRENO_ESTADOS } from '@/types';
import { ESTADO_BADGE, ESTADO_LEGEND, ESTADO_MAP_STYLE, ESTADO_MARKER } from './estadoStyles';
import { estadoKey, loadVisitas, saveVisitas } from './estadosStore';

describe('paleta de estados', () => {
  it('cada estado tiene un color de mapa distinto', () => {
    const fills = TERRENO_ESTADOS.map((e) => ESTADO_MAP_STYLE[e].fill);
    const strokes = TERRENO_ESTADOS.map((e) => ESTADO_MAP_STYLE[e].stroke);
    expect(new Set(fills).size).toBe(TERRENO_ESTADOS.length);
    expect(new Set(strokes).size).toBe(TERRENO_ESTADOS.length);
  });

  it('"Vendido" no se parece a "Libre" en mapa, leyenda, ficha ni marcador', () => {
    expect(ESTADO_MAP_STYLE.vendido.stroke).not.toBe(ESTADO_MAP_STYLE.libre.stroke);
    expect(ESTADO_LEGEND.vendido).not.toMatch(/green/);
    expect(ESTADO_BADGE.vendido).not.toMatch(/green/);
    expect(ESTADO_MARKER.vendido).not.toBe(ESTADO_MAP_STYLE.libre.stroke);
  });
});

describe('visitas por proyecto', () => {
  beforeEach(() => window.localStorage.clear());

  it('la misma clave de terreno en dos proyectos no choca', () => {
    expect(estadoKey('proj-001', 'L-01')).not.toBe(estadoKey('proj-002', 'L-01'));
    saveVisitas({ [estadoKey('proj-001', 'L-01')]: 1, [estadoKey('proj-002', 'L-01')]: 2 });
    expect(Object.keys(loadVisitas())).toHaveLength(2);
  });

  it('tolera localStorage corrupto', () => {
    window.localStorage.setItem('terra:visitas:v1', '{no json');
    expect(loadVisitas()).toEqual({});
  });
});
