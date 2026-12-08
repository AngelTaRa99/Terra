import 'server-only';
import { getSql } from './client';
import { liberarVisitasVencidas } from './repo';
import { Coordenada, TerrenoEstado } from '@/types';

export interface TerrenoCotizable {
  proyectoNombre: string;
  clave: string;
  areaM2: number;
  perimetroM: number;
  medidasLados: number[];
  ubicacion: Coordenada[];
  precioM2: number;
  estado: TerrenoEstado;
}

export async function getTerrenoCotizable(
  tenantId: string,
  proyectoId: string,
  clave: string
): Promise<TerrenoCotizable | null> {
  await liberarVisitasVencidas(tenantId);
  const rows = await getSql()<
    { proyecto: string; clave: string; area_m2: string; perimetro_m: string; medidas_lados: string[]; ubicacion: Coordenada[]; precio_m2: string; estado: TerrenoEstado }[]
  >`
    SELECT p.nombre AS proyecto, t.clave, t.area_m2, t.perimetro_m, t.medidas_lados, t.ubicacion, t.precio_m2, t.estado
      FROM terrenos t JOIN proyectos p ON p.id = t.proyecto_id
     WHERE t.tenant_id = ${tenantId} AND t.proyecto_id = ${proyectoId} AND t.clave = ${clave}`;
  const r = rows[0];
  if (!r) return null;
  return {
    proyectoNombre: r.proyecto,
    clave: r.clave,
    areaM2: Number(r.area_m2),
    perimetroM: Number(r.perimetro_m),
    medidasLados: r.medidas_lados.map(Number),
    ubicacion: r.ubicacion,
    precioM2: Number(r.precio_m2),
    estado: r.estado,
  };
}

/** Registra la cotización y devuelve su folio y la hora del servidor. */
export async function registrarCotizacion(c: {
  tenantId: string;
  proyectoId: string;
  clave: string;
  usuarioId: string;
  cliente: string | null;
  areaM2: number;
  precioM2: number;
  total: number;
  enganchePct: number | null;
  meses: number | null;
}): Promise<{ folio: number; fecha: Date }> {
  const [r] = await getSql()<{ id: string; created_at: Date }[]>`
    INSERT INTO cotizaciones (tenant_id, proyecto_id, clave_terreno, usuario_id, cliente, area_m2, precio_m2,
                              total, enganche_pct, meses)
    VALUES (${c.tenantId}, ${c.proyectoId}, ${c.clave}, ${c.usuarioId}, ${c.cliente}, ${c.areaM2}, ${c.precioM2},
            ${c.total}, ${c.enganchePct}, ${c.meses})
    RETURNING id, created_at`;
  return { folio: Number(r.id), fecha: r.created_at };
}

export async function getLogoParaPdf(tenantId: string): Promise<{ data: Buffer; tipo: string } | null> {
  const rows = await getSql()<{ logo_data: Buffer | null; logo_tipo: string | null }[]>`
    SELECT logo_data, logo_tipo FROM tenants WHERE id = ${tenantId}`;
  const r = rows[0];
  return r?.logo_data && r.logo_tipo ? { data: r.logo_data, tipo: r.logo_tipo } : null;
}
