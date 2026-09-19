import { TerrenoEstado } from '@/types';

export type EstadoMap = Record<string, TerrenoEstado>;

const KEY = 'terra:estados:v1';
const VISITAS_KEY = 'terra:visitas:v1';

export function estadoKey(proyectoId: string, idTerreno: string): string {
  return `${proyectoId}:${idTerreno}`;
}

export function loadEstados(): EstadoMap {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as EstadoMap) : {};
  } catch {
    return {};
  }
}

export function saveEstados(map: EstadoMap): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(map));
  } catch {}
}

export function loadVisitas(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(VISITAS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function saveVisitas(map: Record<string, number>): void {
  try {
    window.localStorage.setItem(VISITAS_KEY, JSON.stringify(map));
  } catch {}
}