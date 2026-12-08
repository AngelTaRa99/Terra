import 'server-only';
import { getSql } from './client';
import postgres from 'postgres';
import { Coordenada, Inventario, Proyecto, Terreno, TerrenoEstado } from '@/types';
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
  logo_version: number;
  tiene_logo: boolean;
}

function toTenant(r: TenantRow): Tenant {
  return {
    id: r.id,
    nombre: r.nombre,
    dominio: r.dominio,
    tema: r.tema,
    // Un logo subido desde /superadmin gana sobre logo_url; ?v= rompe la caché al cambiarlo.
    logoUrl: r.tiene_logo ? `/api/logo/${r.id}?v=${r.logo_version}` : r.logo_url,
    emailContacto: r.email_contacto,
    whatsapp: r.whatsapp,
    visitaTimeoutMin: r.visita_timeout_min,
  };
}

const TENANT_COLS =
  'id, nombre, dominio, tema, logo_url, email_contacto, whatsapp, visita_timeout_min, logo_version, (logo_data IS NOT NULL) AS tiene_logo';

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
  visita_expira_at: Date | null;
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
    visita_expira_at: r.visita_expira_at ? r.visita_expira_at.toISOString() : null,
  };
}

export type Db = postgres.Sql | postgres.TransactionSql;

/**
 * Libera las visitas vencidas del tenant (expiración perezosa, sin cron) y las
 * registra en la bitácora con usuario NULL. Si dos peticiones corren a la vez,
 * el bloqueo de fila del UPDATE evita eventos duplicados.
 */
export async function liberarVisitasVencidas(tenantId: string, db: Db = getSql()): Promise<number> {
  const rows = await db`
    WITH liberados AS (
      UPDATE terrenos
         SET estado = 'libre', visita_expira_at = NULL, actualizado_por = NULL, updated_at = NOW()
       WHERE tenant_id = ${tenantId} AND estado = 'en_visita' AND visita_expira_at < NOW()
      RETURNING tenant_id, proyecto_id, clave
    )
    INSERT INTO terreno_eventos (tenant_id, proyecto_id, clave, estado_anterior, estado_nuevo, usuario_id)
    SELECT tenant_id, proyecto_id, clave, 'en_visita', 'libre', NULL FROM liberados
    RETURNING id`;
  return rows.length;
}

/** Inventario público del tenant con la hora del servidor de base de datos. */
export async function getInventario(tenantId: string): Promise<Inventario> {
  await liberarVisitasVencidas(tenantId);
  const [proyectos, [{ ahora }]] = await Promise.all([
    listProyectosPublicados(tenantId, { liberar: false }),
    getSql()<{ ahora: Date }[]>`SELECT NOW() AS ahora`,
  ]);
  return { proyectos, serverNow: ahora.toISOString() };
}

/** Proyectos publicados del tenant con sus terrenos, ordenados por nombre. */
export async function listProyectosPublicados(
  tenantId: string,
  opts: { liberar?: boolean } = {}
): Promise<Proyecto[]> {
  const sql = getSql();
  if (opts.liberar !== false) await liberarVisitasVencidas(tenantId);
  const proyectos = await sql<ProyectoRow[]>`
    SELECT id, slug, nombre, centro FROM proyectos
     WHERE tenant_id = ${tenantId} AND publicado
     ORDER BY nombre`;
  if (proyectos.length === 0) return [];

  const terrenos = await sql<TerrenoRow[]>`
    SELECT proyecto_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2, estado,
           visita_expira_at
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

export type CambioEstadoResultado =
  | { tipo: 'ok'; estado: TerrenoEstado; visita_expira_at: string | null }
  | { tipo: 'conflicto'; estado: TerrenoEstado; visita_expira_at: string | null }
  | { tipo: 'bloqueado'; estado: TerrenoEstado; visita_expira_at: string | null; responsable: string | null }
  | { tipo: 'con_venta'; estado: TerrenoEstado; visita_expira_at: string | null; folio: number }
  | { tipo: 'no_encontrado' };

/**
 * Cambia el estado de un terreno del tenant con control de concurrencia: solo
 * se aplica si el estado actual es el que el vendedor estaba viendo
 * (`esperado`). Si otro vendedor se adelantó devuelve 'conflicto' con el estado
 * real. Un terreno de otro tenant se reporta como 'no_encontrado'.
 * La caducidad de la visita la calcula la base con el timeout del tenant.
 *
 * Regla de negocio: un terreno que no está libre (en visita, apartado o
 * vendido) solo lo puede cambiar quien lo puso en ese estado o un admin. Si
 * otro vendedor lo intenta devuelve 'bloqueado' con el nombre del responsable.
 * Las visitas vencidas se liberan antes, así que dejan de bloquear.
 * Un terreno vendido con una venta activa no cambia de estado aquí: hay que
 * cancelar la venta (devuelve 'con_venta' con su folio).
 */
export async function cambiarEstadoTerreno(params: {
  tenantId: string;
  proyectoId: string;
  clave: string;
  esperado: TerrenoEstado;
  nuevo: TerrenoEstado;
  usuarioId: string;
  esAdmin: boolean;
}): Promise<CambioEstadoResultado> {
  const { tenantId, proyectoId, clave, esperado, nuevo, usuarioId, esAdmin } = params;
  const iso = (d: Date | null) => (d ? d.toISOString() : null);

  return getSql().begin(async (tx) => {
    await liberarVisitasVencidas(tenantId, tx);

    const updated = await tx<{ estado: TerrenoEstado; visita_expira_at: Date | null }[]>`
      UPDATE terrenos t
         SET estado = ${nuevo}::terreno_estado,
             visita_expira_at = CASE
               WHEN ${nuevo}::terreno_estado = 'en_visita' AND te.visita_timeout_min > 0
               THEN NOW() + make_interval(mins => te.visita_timeout_min)
             END,
             actualizado_por = ${usuarioId}, updated_at = NOW()
        FROM tenants te
       WHERE te.id = t.tenant_id
         AND t.tenant_id = ${tenantId} AND t.proyecto_id = ${proyectoId} AND t.clave = ${clave}
         AND t.estado = ${esperado}::terreno_estado
         AND (t.estado = 'libre' OR t.actualizado_por IS NULL
              OR t.actualizado_por = ${usuarioId} OR ${esAdmin}::boolean)
         AND NOT (t.estado = 'vendido' AND EXISTS (
               SELECT 1 FROM ventas v
                WHERE v.proyecto_id = t.proyecto_id AND v.clave_terreno = t.clave AND v.estado = 'activa'))
      RETURNING t.estado, t.visita_expira_at`;

    if (updated.length > 0) {
      await tx`
        INSERT INTO terreno_eventos (tenant_id, proyecto_id, clave, estado_anterior, estado_nuevo, usuario_id)
        VALUES (${tenantId}, ${proyectoId}, ${clave}, ${esperado}::terreno_estado,
                ${nuevo}::terreno_estado, ${usuarioId})`;
      return { tipo: 'ok', estado: updated[0].estado, visita_expira_at: iso(updated[0].visita_expira_at) };
    }

    const [actual] = await tx<
      { estado: TerrenoEstado; visita_expira_at: Date | null; responsable: string | null }[]
    >`
      SELECT t.estado, t.visita_expira_at, u.nombre AS responsable
        FROM terrenos t LEFT JOIN usuarios u ON u.id = t.actualizado_por
       WHERE t.tenant_id = ${tenantId} AND t.proyecto_id = ${proyectoId} AND t.clave = ${clave}`;
    if (!actual) return { tipo: 'no_encontrado' };
    const base = { estado: actual.estado, visita_expira_at: iso(actual.visita_expira_at) };
    if (actual.estado !== esperado) return { tipo: 'conflicto', ...base };
    if (actual.estado === 'vendido') {
      const [v] = await tx<{ id: string }[]>`
        SELECT id FROM ventas WHERE proyecto_id = ${proyectoId} AND clave_terreno = ${clave} AND estado = 'activa'`;
      if (v) return { tipo: 'con_venta', ...base, folio: Number(v.id) };
    }
    return { tipo: 'bloqueado', ...base, responsable: actual.responsable };
  });
}

export type UsuarioRol = 'superadmin' | 'admin' | 'vendedor';

export interface UsuarioAuth {
  id: string;
  tenantId: string | null;
  nombre: string;
  email: string;
  rol: UsuarioRol;
  passwordHash: string;
  sessionVersion: number;
}

export async function findUsuarioByEmail(email: string): Promise<UsuarioAuth | null> {
  const rows = await getSql()<
    {
      id: string;
      tenant_id: string | null;
      nombre: string;
      email: string;
      rol: UsuarioRol;
      password_hash: string;
      session_version: number;
    }[]
  >`
    SELECT u.id, u.tenant_id, u.nombre, u.email, u.rol, u.password_hash, u.session_version
      FROM usuarios u LEFT JOIN tenants t ON t.id = u.tenant_id
     WHERE u.email = ${email.toLowerCase()} AND u.activo
       AND (u.tenant_id IS NULL OR t.activo)`;
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    tenantId: r.tenant_id,
    nombre: r.nombre,
    email: r.email,
    rol: r.rol,
    passwordHash: r.password_hash,
    sessionVersion: r.session_version,
  };
}

/** Datos vigentes del usuario para validar una sesión (activo, marca activa, rol, versión). */
export async function getUsuarioSesion(userId: string): Promise<{
  tenantId: string | null;
  nombre: string;
  rol: UsuarioRol;
  sessionVersion: number;
} | null> {
  const rows = await getSql()<
    { tenant_id: string | null; nombre: string; rol: UsuarioRol; session_version: number }[]
  >`
    SELECT u.tenant_id, u.nombre, u.rol, u.session_version
      FROM usuarios u LEFT JOIN tenants t ON t.id = u.tenant_id
     WHERE u.id = ${userId} AND u.activo AND (u.tenant_id IS NULL OR t.activo)`;
  const r = rows[0];
  return r
    ? { tenantId: r.tenant_id, nombre: r.nombre, rol: r.rol, sessionVersion: r.session_version }
    : null;
}

/** Invalida todas las sesiones abiertas del usuario. */
export async function revocarSesiones(userId: string): Promise<void> {
  await getSql()`UPDATE usuarios SET session_version = session_version + 1 WHERE id = ${userId}`;
}

/**
 * Solo modo demo: crea el vendedor de prueba si falta (contraseña aleatoria,
 * nadie la conoce) y lo devuelve. Permite probar con dos vendedores sin seed.
 */
export async function asegurarUsuarioDemo(
  tenantId: string,
  demo: { nombre: string; email: string },
  passwordHash: string
): Promise<UsuarioAuth | null> {
  await getSql()`
    INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
    VALUES (${tenantId}, ${demo.nombre}, ${demo.email}, ${passwordHash}, 'vendedor')
    ON CONFLICT (email) DO NOTHING`;
  return findUsuarioByEmail(demo.email);
}

/** Logo subido de la marca (bytes y tipo), o null. Se sirve aunque la marca esté suspendida. */
export async function getLogo(tenantId: string): Promise<{ data: Buffer; tipo: string; version: number } | null> {
  const rows = await getSql()<{ logo_data: Buffer | null; logo_tipo: string | null; logo_version: number }[]>`
    SELECT logo_data, logo_tipo, logo_version FROM tenants WHERE id = ${tenantId}`;
  const r = rows[0];
  return r?.logo_data && r.logo_tipo ? { data: r.logo_data, tipo: r.logo_tipo, version: r.logo_version } : null;
}
