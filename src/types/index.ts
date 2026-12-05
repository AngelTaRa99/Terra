export type TerrenoEstado = 'libre' | 'en_visita' | 'apartado' | 'vendido';

export const TERRENO_ESTADOS: readonly TerrenoEstado[] = [
  'libre',
  'en_visita',
  'apartado',
  'vendido',
];

export interface Coordenada {
  lat: number;
  lng: number;
}

export interface Terreno {
  id_terreno: string;
  proyecto_id: string;
  area_m2: number;
  perimetro: number;
  medidas_lados: number[];
  ubicacion: Coordenada[];
  precio_metro_cuadrado: number;
  estado: TerrenoEstado;
  /** ISO 8601. Solo en visitas con caducidad; la fija el servidor. */
  visita_expira_at: string | null;
}

export interface Proyecto {
  id: string;
  slug: string;
  nombre: string;
  coordenadas_centro: Coordenada;
  terrenos: Terreno[];
}

/** Respuesta de GET /api/terrenos. serverNow permite calcular cuentas regresivas con el reloj del servidor. */
export interface Inventario {
  proyectos: Proyecto[];
  serverNow: string;
}
