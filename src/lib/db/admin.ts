import 'server-only';
import { getSql } from './client';
import { liberarVisitasVencidas } from './repo';
import { centroid } from '@/lib/geo';
import type { TerrenoImportado } from '@/lib/kmzImport';
import { TerrenoEstado } from '@/types';

/**
 * Operaciones del panel /admin. Todas reciben el tenantId de la sesión del
 * admin; un id de otro tenant se trata como inexistente.
 */

// ---------- Proyectos ----------

export interface ProyectoAdmin {
  id: string;
  slug: string;
  nombre: string;
  publicado: boolean;
  createdAt: string;
  total: number;
  porEstado: Record<TerrenoEstado, number>;
}

const ESTADOS_VACIOS = (): Record<TerrenoEstado, number> => ({ libre: 0, en_visita: 0, apartado: 0, vendido: 0 });

export async function listProyectosAdmin(tenantId: string): Promise<ProyectoAdmin[]> {
  const sql = getSql();
  await liberarVisitasVencidas(tenantId);
  const rows = await sql<
    { id: string; slug: string; nombre: string; publicado: boolean; created_at: Date; estado: TerrenoEstado | null; n: number }[]
  >`
    SELECT p.id, p.slug, p.nombre, p.publicado, p.created_at, t.estado, count(t.clave)::int AS n
      FROM proyectos p LEFT JOIN terrenos t ON t.proyecto_id = p.id
     WHERE p.tenant_id = ${tenantId}
     GROUP BY p.id, t.estado
     ORDER BY p.nombre`;
  const map = new Map<string, ProyectoAdmin>();
  for (const r of rows) {
    let p = map.get(r.id);
    if (!p) {
      p = {
        id: r.id, slug: r.slug, nombre: r.nombre, publicado: r.publicado,
        createdAt: r.created_at.toISOString(), total: 0, porEstado: ESTADOS_VACIOS(),
      };
      map.set(r.id, p);
    }
    if (r.estado) {
      p.porEstado[r.estado] += r.n;
      p.total += r.n;
    }
  }
  return Array.from(map.values());
}

export interface TerrenoAdmin {
  clave: string;
  area_m2: number;
  precio_m2: number;
  estado: TerrenoEstado;
  responsable: string | null;
  updatedAt: string;
}

export async function getProyectoAdmin(
  tenantId: string,
  proyectoId: string
): Promise<{ proyecto: Omit<ProyectoAdmin, 'total' | 'porEstado'>; terrenos: TerrenoAdmin[] } | null> {
  const sql = getSql();
  await liberarVisitasVencidas(tenantId);
  const [p] = await sql<{ id: string; slug: string; nombre: string; publicado: boolean; created_at: Date }[]>`
    SELECT id, slug, nombre, publicado, created_at FROM proyectos
     WHERE id = ${proyectoId} AND tenant_id = ${tenantId}`;
  if (!p) return null;
  const ts = await sql<
    { clave: string; area_m2: string; precio_m2: string; estado: TerrenoEstado; responsable: string | null; updated_at: Date }[]
  >`
    SELECT t.clave, t.area_m2, t.precio_m2, t.estado, u.nombre AS responsable, t.updated_at
      FROM terrenos t LEFT JOIN usuarios u ON u.id = t.actualizado_por
     WHERE t.proyecto_id = ${proyectoId} AND t.tenant_id = ${tenantId}
     ORDER BY t.clave`;
  return {
    proyecto: { id: p.id, slug: p.slug, nombre: p.nombre, publicado: p.publicado, createdAt: p.created_at.toISOString() },
    terrenos: ts.map((t) => ({
      clave: t.clave,
      area_m2: Number(t.area_m2),
      precio_m2: Number(t.precio_m2),
      estado: t.estado,
      responsable: t.responsable,
      updatedAt: t.updated_at.toISOString(),
    })),
  };
}

export interface ComparacionImportacion {
  nuevos: string[];
  actualizados: string[];
  /** Terrenos del proyecto que ya no vienen en el archivo. */
  quitados: string[];
  /** Ya no vienen en el archivo, pero no están libres: se conservan. */
  conservados: { clave: string; estado: TerrenoEstado }[];
}

/** Qué pasaría al aplicar el archivo a un proyecto (o a uno nuevo si proyectoId es null). */
export async function compararImportacion(
  tenantId: string,
  proyectoId: string | null,
  terrenos: TerrenoImportado[]
): Promise<ComparacionImportacion | null> {
  const claves = new Set(terrenos.map((t) => t.clave));
  if (!proyectoId) return { nuevos: Array.from(claves), actualizados: [], quitados: [], conservados: [] };
  const sql = getSql();
  const existe = await sql`SELECT 1 FROM proyectos WHERE id = ${proyectoId} AND tenant_id = ${tenantId}`;
  if (existe.length === 0) return null;
  const actuales = await sql<{ clave: string; estado: TerrenoEstado }[]>`
    SELECT clave, estado FROM terrenos WHERE proyecto_id = ${proyectoId} AND tenant_id = ${tenantId}`;
  const actualesSet = new Set(actuales.map((a) => a.clave));
  return {
    nuevos: Array.from(claves).filter((c) => !actualesSet.has(c)),
    actualizados: Array.from(claves).filter((c) => actualesSet.has(c)),
    quitados: actuales.filter((a) => !claves.has(a.clave) && a.estado === 'libre').map((a) => a.clave),
    conservados: actuales.filter((a) => !claves.has(a.clave) && a.estado !== 'libre'),
  };
}

export type ImportarResultado =
  | { tipo: 'ok'; proyectoId: string; comparacion: ComparacionImportacion }
  | { tipo: 'slug_ocupado' }
  | { tipo: 'no_encontrado' };

/**
 * Crea un proyecto desde un KMZ, o actualiza la geometría de uno existente.
 * En uno existente: los terrenos que siguen conservan estado, precio y
 * responsable (solo cambia su geometría); los nuevos entran con el estado y el
 * precio del archivo; los que ya no vienen se borran solo si están libres.
 */
export async function importarProyecto(params: {
  tenantId: string;
  proyectoId: string | null;
  nombre?: string;
  slug?: string;
  publicar?: boolean;
  terrenos: TerrenoImportado[];
}): Promise<ImportarResultado> {
  const { tenantId, terrenos } = params;
  const centro = centroid(terrenos.flatMap((t) => t.ubicacion));

  return getSql().begin(async (tx) => {
    let proyectoId = params.proyectoId;
    if (proyectoId) {
      const upd = await tx`
        UPDATE proyectos SET centro = ${tx.json(centro)}
         WHERE id = ${proyectoId} AND tenant_id = ${tenantId} RETURNING id`;
      if (upd.length === 0) return { tipo: 'no_encontrado' };
    } else {
      const ins = await tx<{ id: string }[]>`
        INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
        VALUES (${tenantId}, ${params.slug!}, ${params.nombre!}, ${tx.json(centro)}, ${params.publicar ?? false})
        ON CONFLICT (tenant_id, slug) DO NOTHING
        RETURNING id`;
      if (ins.length === 0) return { tipo: 'slug_ocupado' };
      proyectoId = ins[0].id;
    }

    const actuales = await tx<{ clave: string; estado: TerrenoEstado }[]>`
      SELECT clave, estado FROM terrenos WHERE proyecto_id = ${proyectoId} FOR UPDATE`;
    const actualesSet = new Set(actuales.map((a) => a.clave));
    const claves = new Set(terrenos.map((t) => t.clave));

    // Inserción por lotes: un INSERT por terreno sería lento con miles.
    const LOTE = 500;
    for (let i = 0; i < terrenos.length; i += LOTE) {
      const filas = terrenos.slice(i, i + LOTE).map((t) => ({
        proyecto_id: proyectoId,
        tenant_id: tenantId,
        clave: t.clave,
        ubicacion: JSON.stringify(t.ubicacion),
        area_m2: t.area_m2,
        perimetro_m: t.perimetro,
        medidas_lados: `{${t.medidas_lados.join(',')}}`,
        precio_m2: t.precio_m2,
        estado: t.estado,
      }));
      await tx`
        INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m,
                              medidas_lados, precio_m2, estado)
        SELECT f.proyecto_id::uuid, f.tenant_id, f.clave, f.ubicacion::jsonb, f.area_m2::numeric,
               f.perimetro_m::numeric, f.medidas_lados::numeric[], f.precio_m2::numeric,
               f.estado::terreno_estado
          FROM jsonb_to_recordset(${tx.json(filas)}) AS f(
            proyecto_id text, tenant_id text, clave text, ubicacion text, area_m2 float8,
            perimetro_m float8, medidas_lados text, precio_m2 float8, estado text)
        ON CONFLICT (proyecto_id, clave) DO UPDATE SET
          ubicacion = EXCLUDED.ubicacion, area_m2 = EXCLUDED.area_m2,
          perimetro_m = EXCLUDED.perimetro_m, medidas_lados = EXCLUDED.medidas_lados,
          updated_at = NOW()`;
    }

    const quitados = actuales.filter((a) => !claves.has(a.clave) && a.estado === 'libre').map((a) => a.clave);
    if (quitados.length) {
      await tx`DELETE FROM terrenos WHERE proyecto_id = ${proyectoId} AND clave IN ${tx(quitados)} AND estado = 'libre'`;
    }

    return {
      tipo: 'ok',
      proyectoId: proyectoId!,
      comparacion: {
        nuevos: Array.from(claves).filter((c) => !actualesSet.has(c)),
        actualizados: Array.from(claves).filter((c) => actualesSet.has(c)),
        quitados,
        conservados: actuales.filter((a) => !claves.has(a.clave) && a.estado !== 'libre'),
      },
    };
  });
}

export async function actualizarProyecto(
  tenantId: string,
  proyectoId: string,
  cambios: { nombre?: string; publicado?: boolean }
): Promise<boolean> {
  const rows = await getSql()`
    UPDATE proyectos SET
      nombre = COALESCE(${cambios.nombre ?? null}, nombre),
      publicado = COALESCE(${cambios.publicado ?? null}::boolean, publicado)
     WHERE id = ${proyectoId} AND tenant_id = ${tenantId}
    RETURNING id`;
  return rows.length > 0;
}

// ---------- Precios ----------

export async function setPrecio(
  tenantId: string,
  proyectoId: string,
  clave: string,
  precio: number
): Promise<boolean> {
  const rows = await getSql()`
    UPDATE terrenos SET precio_m2 = ${precio}, updated_at = NOW()
     WHERE tenant_id = ${tenantId} AND proyecto_id = ${proyectoId} AND clave = ${clave}
    RETURNING clave`;
  return rows.length > 0;
}

/** Aplica una lista de precios en una sola transacción; reporta las claves que no existen. */
export async function setPrecios(
  tenantId: string,
  proyectoId: string,
  filas: { clave: string; precio: number }[]
): Promise<{ actualizados: number; noEncontrados: string[] } | null> {
  return getSql().begin(async (tx) => {
    const existe = await tx`SELECT 1 FROM proyectos WHERE id = ${proyectoId} AND tenant_id = ${tenantId}`;
    if (existe.length === 0) return null;
    if (filas.length === 0) return { actualizados: 0, noEncontrados: [] };
    const rows = await tx<{ clave: string }[]>`
      UPDATE terrenos t SET precio_m2 = f.precio, updated_at = NOW()
        FROM jsonb_to_recordset(${tx.json(filas)}) AS f(clave text, precio numeric)
       WHERE t.tenant_id = ${tenantId} AND t.proyecto_id = ${proyectoId} AND t.clave = f.clave
      RETURNING t.clave`;
    const hechos = new Set(rows.map((r) => r.clave));
    return { actualizados: hechos.size, noEncontrados: filas.map((f) => f.clave).filter((c) => !hechos.has(c)) };
  });
}

// ---------- Usuarios ----------

export interface UsuarioAdmin {
  id: string;
  nombre: string;
  email: string;
  rol: 'admin' | 'vendedor';
  activo: boolean;
  createdAt: string;
  prospectosAbiertos: number;
}

export async function listUsuariosAdmin(tenantId: string): Promise<UsuarioAdmin[]> {
  const rows = await getSql()<
    { id: string; nombre: string; email: string; rol: 'admin' | 'vendedor'; activo: boolean; created_at: Date; abiertos: number }[]
  >`
    SELECT u.id, u.nombre, u.email, u.rol::text AS rol, u.activo, u.created_at,
           (SELECT count(*)::int FROM leads l
             WHERE l.asignado_a = u.id AND l.estado IN ('nuevo', 'contactado')) AS abiertos
      FROM usuarios u
     WHERE u.tenant_id = ${tenantId} AND u.rol IN ('admin', 'vendedor')
     ORDER BY u.activo DESC, u.rol, u.nombre`;
  return rows.map((r) => ({
    id: r.id, nombre: r.nombre, email: r.email, rol: r.rol, activo: r.activo,
    createdAt: r.created_at.toISOString(), prospectosAbiertos: r.abiertos,
  }));
}

export async function crearUsuario(params: {
  tenantId: string;
  nombre: string;
  email: string;
  rol: 'admin' | 'vendedor';
  passwordHash: string;
}): Promise<{ tipo: 'ok'; id: string } | { tipo: 'email_ocupado' }> {
  const rows = await getSql()<{ id: string }[]>`
    INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
    VALUES (${params.tenantId}, ${params.nombre}, ${params.email.toLowerCase()}, ${params.passwordHash},
            ${params.rol}::usuario_rol)
    ON CONFLICT (email) DO NOTHING
    RETURNING id`;
  return rows[0] ? { tipo: 'ok', id: rows[0].id } : { tipo: 'email_ocupado' };
}

/**
 * Cambia nombre, rol, estado activo o contraseña de un usuario del tenant.
 * Desactivar, cambiar el rol o la contraseña cierra todas sus sesiones.
 */
export async function actualizarUsuario(
  tenantId: string,
  usuarioId: string,
  cambios: { nombre?: string; rol?: 'admin' | 'vendedor'; activo?: boolean; passwordHash?: string }
): Promise<boolean> {
  const rows = await getSql()`
    UPDATE usuarios SET
      nombre = COALESCE(${cambios.nombre ?? null}, nombre),
      rol = COALESCE(${cambios.rol ?? null}::usuario_rol, rol),
      activo = COALESCE(${cambios.activo ?? null}::boolean, activo),
      password_hash = COALESCE(${cambios.passwordHash ?? null}, password_hash),
      session_version = session_version + CASE
        WHEN (${cambios.rol ?? null}::usuario_rol IS NOT NULL AND ${cambios.rol ?? null}::usuario_rol <> rol)
          OR (${cambios.activo ?? null}::boolean = false AND activo)
          OR ${cambios.passwordHash ?? null}::text IS NOT NULL
        THEN 1 ELSE 0 END
     WHERE id = ${usuarioId} AND tenant_id = ${tenantId} AND rol IN ('admin', 'vendedor')
    RETURNING id`;
  return rows.length > 0;
}

/** Admins activos del tenant (para no dejar una marca sin administrador). */
export async function contarAdminsActivos(tenantId: string): Promise<number> {
  const [{ n }] = await getSql()<{ n: number }[]>`
    SELECT count(*)::int AS n FROM usuarios WHERE tenant_id = ${tenantId} AND rol = 'admin' AND activo`;
  return n;
}

/** Cambio de contraseña propio (verifica la actual en la ruta). */
export async function getPasswordHash(usuarioId: string): Promise<string | null> {
  const rows = await getSql()<{ password_hash: string }[]>`
    SELECT password_hash FROM usuarios WHERE id = ${usuarioId} AND activo`;
  return rows[0]?.password_hash ?? null;
}

/** Guarda la contraseña nueva y sube la versión de sesión; devuelve la versión nueva. */
export async function cambiarPasswordPropia(usuarioId: string, passwordHash: string): Promise<number | null> {
  const rows = await getSql()<{ session_version: number }[]>`
    UPDATE usuarios SET password_hash = ${passwordHash}, session_version = session_version + 1
     WHERE id = ${usuarioId} AND activo RETURNING session_version`;
  return rows[0]?.session_version ?? null;
}

// ---------- Reportes ----------

export interface ResumenInventario {
  proyectos: {
    id: string;
    nombre: string;
    publicado: boolean;
    estados: Record<TerrenoEstado, { terrenos: number; area: number; valor: number }>;
  }[];
  prospectos: {
    porEstado: Record<string, number>;
    porVendedor: { nombre: string | null; abiertos: number; total: number }[];
    ultimos30Dias: number;
  };
}

export async function getResumen(tenantId: string): Promise<ResumenInventario> {
  const sql = getSql();
  await liberarVisitasVencidas(tenantId);
  const [inv, lpe, lpv, [{ n30 }]] = await Promise.all([
    sql<{ id: string; nombre: string; publicado: boolean; estado: TerrenoEstado | null; n: number; area: string | null; valor: string | null }[]>`
      SELECT p.id, p.nombre, p.publicado, t.estado, count(t.clave)::int AS n,
             sum(t.area_m2) AS area, sum(t.area_m2 * t.precio_m2) AS valor
        FROM proyectos p LEFT JOIN terrenos t ON t.proyecto_id = p.id
       WHERE p.tenant_id = ${tenantId}
       GROUP BY p.id, t.estado ORDER BY p.nombre`,
    sql<{ estado: string; n: number }[]>`
      SELECT estado::text, count(*)::int AS n FROM leads WHERE tenant_id = ${tenantId} GROUP BY estado`,
    sql<{ nombre: string | null; abiertos: number; total: number }[]>`
      SELECT u.nombre,
             count(*) FILTER (WHERE l.estado IN ('nuevo', 'contactado'))::int AS abiertos,
             count(*)::int AS total
        FROM leads l LEFT JOIN usuarios u ON u.id = l.asignado_a
       WHERE l.tenant_id = ${tenantId}
       GROUP BY u.nombre ORDER BY total DESC`,
    sql<{ n30: number }[]>`
      SELECT count(*)::int AS n30 FROM leads
       WHERE tenant_id = ${tenantId} AND created_at > NOW() - interval '30 days'`,
  ]);
  const vacio = () => ({ terrenos: 0, area: 0, valor: 0 });
  const proyectos = new Map<string, ResumenInventario['proyectos'][number]>();
  for (const r of inv) {
    let p = proyectos.get(r.id);
    if (!p) {
      p = { id: r.id, nombre: r.nombre, publicado: r.publicado,
            estados: { libre: vacio(), en_visita: vacio(), apartado: vacio(), vendido: vacio() } };
      proyectos.set(r.id, p);
    }
    if (r.estado) p.estados[r.estado] = { terrenos: r.n, area: Number(r.area ?? 0), valor: Number(r.valor ?? 0) };
  }
  return {
    proyectos: Array.from(proyectos.values()),
    prospectos: {
      porEstado: Object.fromEntries(lpe.map((r) => [r.estado, r.n])),
      porVendedor: lpv,
      ultimos30Dias: n30,
    },
  };
}

export interface EventoBitacora {
  id: number;
  fecha: string;
  proyecto: string;
  clave: string;
  anterior: TerrenoEstado | null;
  nuevo: TerrenoEstado;
  usuario: string | null;
}

/** Bitácora de cambios de estado, del más reciente al más antiguo, paginada por id. */
export async function getBitacora(params: {
  tenantId: string;
  proyectoId?: string | null;
  usuarioId?: string | null;
  antesDe?: number | null;
  limite?: number;
}): Promise<EventoBitacora[]> {
  const { tenantId } = params;
  const limite = Math.min(params.limite ?? 100, 1000);
  const rows = await getSql()<
    { id: string; created_at: Date; proyecto: string; clave: string; estado_anterior: TerrenoEstado | null; estado_nuevo: TerrenoEstado; usuario: string | null }[]
  >`
    SELECT e.id, e.created_at, p.nombre AS proyecto, e.clave, e.estado_anterior, e.estado_nuevo,
           u.nombre AS usuario
      FROM terreno_eventos e
      JOIN proyectos p ON p.id = e.proyecto_id
      LEFT JOIN usuarios u ON u.id = e.usuario_id
     WHERE e.tenant_id = ${tenantId}
       AND (${params.proyectoId ?? null}::uuid IS NULL OR e.proyecto_id = ${params.proyectoId ?? null}::uuid)
       AND (${params.usuarioId ?? null}::uuid IS NULL OR e.usuario_id = ${params.usuarioId ?? null}::uuid)
       AND (${params.antesDe ?? null}::bigint IS NULL OR e.id < ${params.antesDe ?? null}::bigint)
     ORDER BY e.id DESC
     LIMIT ${limite}`;
  return rows.map((r) => ({
    id: Number(r.id),
    fecha: r.created_at.toISOString(),
    proyecto: r.proyecto,
    clave: r.clave,
    anterior: r.estado_anterior,
    nuevo: r.estado_nuevo,
    usuario: r.usuario,
  }));
}
