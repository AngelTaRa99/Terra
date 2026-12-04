const VISITAS_KEY = 'terra:visitas:v1';

export function estadoKey(proyectoId: string, idTerreno: string): string {
  return `${proyectoId}:${idTerreno}`;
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