import 'server-only';
import { getSql } from './client';
import { Coordenada, Proyecto, Terreno, TerrenoEstado } from '@/types';
import { Tenant, TenantOption, TenantTheme } from '@/types/tenant';

/**
 * Repositorio de datos. Toda función de negocio recibe tenantId de forma
 * obligatoria: viene de la sesión (escritura) o del host (lectura pública),
 * nunca del cuerpo de la petición.
 */

interface TenantRow {
  id: string;
  nombre: string;
  dominio: string | null;
  tema: TenantTheme;
  logo_url: string | null;
  email_contacto: string;
  whatsapp: string | null;
  visita_timeout_min: number;
}

function toTenant(r: TenantRow): Tenant {
  return {
    id: r.id,
    nombre: r.nombre,
    dominio: r.dominio,
    tema: r.tema,
    logoUrl: r.logo_url,
    emailContacto: r.email_contacto,
    whatsapp: r.whatsapp,
    visitaTimeoutMin: r.visita_timeout_min,
  };
}

const TENANT_COLS = 'id, nombre, dominio, tema, logo_url, email_contacto, whatsapp, visita_timeout_min';

export async function getTenantById(id: string): Promise<Tenant | null> {
  const sql = getSql();
  const rows = await sql<TenantRow[]>`
    SELECT ${sql.unsafe(TENANT_COLS)} FROM tenants WHERE id = ${id} AND activo`;
  return rows[0] ? toTenant(rows[0]) : null;
}

export async function getTenantIdByDomain(dominio: string): Promise<string | null> {
  const rows = await getSql()<{ id: string }[]>`
    SELECT id FROM tenants WHERE dominio = ${dominio} AND activo`;
  return rows[0]?.id ?? null;
}

export async function tenantExists(id: string): Promise<boolean> {
  const rows = await getSql()`SELECT 1 FROM tenants WHERE id = ${id} AND activo`;
  return rows.length > 0;
}

/** Solo para el selector de marca del modo demo. */
export async function listTenantOptions(): Promise<TenantOption[]> {
  return getSql()<TenantOption[]>`
    SELECT id, nombre FROM tenants WHERE activo ORDER BY nombre`;
}

interface ProyectoRow {
  id: string;
  slug: string;
  nombre: string;
  centro: Coordenada;
}

interface TerrenoRow {
  proyecto_id: string;
  clave: string;
  ubicacion: Coordenada[];
  area_m2: string;
  perimetro_m: string;
  medidas_lados: (string | number)[];
  precio_m2: string;
  estado: TerrenoEstado;
}

function toTerreno(r: TerrenoRow): Terreno {
  return {
    id_terreno: r.clave,
    proyecto_id: r.proyecto_id,
    area_m2: Number(r.area_m2),
    perimetro: Number(r.perimetro_m),
    medidas_lados: r.medidas_lados.map(Number),
    ubicacion: r.ubicacion,
    precio_metro_cuadrado: Number(r.precio_m2),
    estado: r.estado,
  };
}

/** Proyectos publicados del tenant con sus terrenos, ordenados por nombre. */
export async function listProyectosPublicados(tenantId: string): Promise<Proyecto[]> {
  const sql = getSql();
  const proyectos = await sql<ProyectoRow[]>`
    SELECT id, slug, nombre, centro FROM proyectos
     WHERE tenant_id = ${tenantId} AND publicado
     ORDER BY nombre`;
  if (proyectos.length === 0) return [];

  const terrenos = await sql<TerrenoRow[]>`
    SELECT proyecto_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2, estado
      FROM terrenos
     WHERE tenant_id = ${tenantId} AND proyecto_id IN ${sql(proyectos.map((p) => p.id))}
     ORDER BY clave`;

  const byProyecto = new Map<string, Terreno[]>();
  for (const row of terrenos) {
    const list = byProyecto.get(row.proyecto_id) ?? [];
    list.push(toTerreno(row));
    byProyecto.set(row.proyecto_id, list);
  }

  return proyectos.map((p) => ({
    id: p.id,
    slug: p.slug,
    nombre: p.nombre,
    coordenadas_centro: p.centro,
    terrenos: byProyecto.get(p.id) ?? [],
  }));
}

/**
 * Cambia el estado de un terreno del tenant. Devuelve false si el terreno no
 * existe en ese tenant (incluye intentos de tocar terrenos de otro tenant).
 */
export async function updateTerrenoEstado(params: {
  tenantId: string;
  proyectoId: string;
  clave: string;
  estado: TerrenoEstado;
  usuarioId: string;
}): Promise<boolean> {
  const { tenantId, proyectoId, clave, estado, usuarioId } = params;
  const rows = await getSql()`
    UPDATE terrenos
       SET estado = ${estado}, visita_expira_at = NULL,
           actualizado_por = ${usuarioId}, updated_at = NOW()
     WHERE tenant_id = ${tenantId} AND proyecto_id = ${proyectoId} AND clave = ${clave}
    RETURNING clave`;
  return rows.length > 0;
}

export type UsuarioRol = 'superadmin' | 'admin' | 'vendedor';

export interface UsuarioAuth {
  id: string;
  tenantId: string | null;
  nombre: string;
  email: string;
  rol: UsuarioRol;
  passwordHash: string;
}

export async function findUsuarioByEmail(email: string): Promise<UsuarioAuth | null> {
  const rows = await getSql()<
    { id: string; tenant_id: string | null; nombre: string; email: string; rol: UsuarioRol; password_hash: string }[]
  >`
    SELECT id, tenant_id, nombre, email, rol, password_hash
      FROM usuarios WHERE email = ${email.toLowerCase()} AND activo`;
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    tenantId: r.tenant_id,
    nombre: r.nombre,
    email: r.email,
    rol: r.rol,
    passwordHash: r.password_hash,
  };
}
