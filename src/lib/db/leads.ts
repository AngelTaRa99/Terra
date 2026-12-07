import 'server-only';
import { getSql } from './client';
import type { Db } from './repo';
import { Lead, LeadEstado, LeadsReparto, VendedorOpcion } from '@/types/lead';

/**
 * Prospectos (leads). Igual que el resto del repositorio, toda función recibe
 * tenantId: del host en el formulario público, de la sesión en la bandeja.
 */

interface LeadRow {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  mensaje: string | null;
  estado: LeadEstado;
  proyecto_id: string | null;
  proyecto_nombre: string | null;
  clave_terreno: string | null;
  asignado_a: string | null;
  asignado_nombre: string | null;
  asignado_at: Date | null;
  created_at: Date;
}

function toLead(r: LeadRow): Lead {
  return {
    id: r.id,
    nombre: r.nombre,
    email: r.email,
    telefono: r.telefono,
    mensaje: r.mensaje,
    estado: r.estado,
    proyectoId: r.proyecto_id,
    proyectoNombre: r.proyecto_nombre,
    claveTerreno: r.clave_terreno,
    asignadoA: r.asignado_a,
    asignadoNombre: r.asignado_nombre,
    asignadoAt: r.asignado_at ? r.asignado_at.toISOString() : null,
    createdAt: r.created_at.toISOString(),
  };
}

async function leadPorId(db: Db, tenantId: string, leadId: string): Promise<Lead | null> {
  const rows = await db<LeadRow[]>`
    SELECT l.id, l.nombre, l.email, l.telefono, l.mensaje, l.estado, l.proyecto_id,
           p.nombre AS proyecto_nombre, l.clave_terreno, l.asignado_a,
           u.nombre AS asignado_nombre, l.asignado_at, l.created_at
      FROM leads l
      LEFT JOIN proyectos p ON p.id = l.proyecto_id
      LEFT JOIN usuarios u ON u.id = l.asignado_a
     WHERE l.tenant_id = ${tenantId} AND l.id = ${leadId}`;
  return rows[0] ? toLead(rows[0]) : null;
}

export async function getRepartoLeads(tenantId: string): Promise<LeadsReparto | null> {
  const rows = await getSql()<{ leads_reparto: LeadsReparto }[]>`
    SELECT leads_reparto FROM tenants WHERE id = ${tenantId} AND activo`;
  return rows[0]?.leads_reparto ?? null;
}

export async function setRepartoLeads(tenantId: string, modo: LeadsReparto): Promise<void> {
  await getSql()`
    UPDATE tenants SET leads_reparto = ${modo}::leads_reparto WHERE id = ${tenantId}`;
}

/** Usuarios activos del tenant que pueden recibir prospectos. */
export async function listVendedores(tenantId: string): Promise<VendedorOpcion[]> {
  return getSql()<VendedorOpcion[]>`
    SELECT id, nombre, rol::text AS rol FROM usuarios
     WHERE tenant_id = ${tenantId} AND activo AND rol IN ('admin', 'vendedor')
     ORDER BY rol DESC, nombre`;
}

export interface NuevoLead {
  tenantId: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  mensaje: string | null;
  proyectoId: string | null;
  claveTerreno: string | null;
  /** Hash de la IP de origen, para limitar envíos entre instancias. */
  origenHash: string | null;
}

export type CrearLeadResultado =
  | { tipo: 'ok'; lead: Lead; motivoAsignacion: 'terreno' | 'turno' | null }
  | { tipo: 'limite' }
  | { tipo: 'terreno_invalido' };

/** Envíos permitidos por la misma IP en la ventana. */
export const LEADS_LIMITE = { ventanaMin: 10, max: 5 };

/**
 * Guarda un prospecto y lo asigna según el modo de la marca:
 * 1. Si pregunta por un terreno que un vendedor activo tiene en visita
 *    (vigente) o apartado, va a ese vendedor, en cualquier modo.
 * 2. En modo automático, por turnos: el vendedor activo con la asignación más
 *    antigua (o ninguna) recibe el siguiente. La fila del tenant se bloquea
 *    para que dos envíos simultáneos no caigan en el mismo turno.
 * 3. En modo manual o bolsa queda sin asignar.
 */
export async function crearLead(nuevo: NuevoLead): Promise<CrearLeadResultado> {
  const { tenantId } = nuevo;
  return getSql().begin(async (tx) => {
    const [tenant] = await tx<{ leads_reparto: LeadsReparto }[]>`
      SELECT leads_reparto FROM tenants WHERE id = ${tenantId} AND activo FOR UPDATE`;
    if (!tenant) return { tipo: 'terreno_invalido' };

    if (nuevo.origenHash) {
      const [{ n }] = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM leads
         WHERE origen_hash = ${nuevo.origenHash}
           AND created_at > NOW() - make_interval(mins => ${LEADS_LIMITE.ventanaMin})`;
      if (n >= LEADS_LIMITE.max) return { tipo: 'limite' };
    }

    let asignadoA: string | null = null;
    let motivo: 'terreno' | 'turno' | null = null;

    if (nuevo.proyectoId) {
      const [terreno] = await tx<{ responsable: string | null }[]>`
        SELECT CASE
                 WHEN (t.estado = 'apartado'
                       OR (t.estado = 'en_visita'
                           AND (t.visita_expira_at IS NULL OR t.visita_expira_at > NOW())))
                  AND u.activo AND u.tenant_id = ${tenantId} AND u.rol IN ('admin', 'vendedor')
                 THEN u.id
               END AS responsable
          FROM proyectos p
          LEFT JOIN terrenos t ON t.proyecto_id = p.id AND t.clave = ${nuevo.claveTerreno}
          LEFT JOIN usuarios u ON u.id = t.actualizado_por
         WHERE p.id = ${nuevo.proyectoId} AND p.tenant_id = ${tenantId} AND p.publicado`;
      if (!terreno) return { tipo: 'terreno_invalido' };
      if (terreno.responsable) {
        asignadoA = terreno.responsable;
        motivo = 'terreno';
      }
    }

    if (!asignadoA && tenant.leads_reparto === 'automatico') {
      const [siguiente] = await tx<{ id: string }[]>`
        SELECT u.id FROM usuarios u
          LEFT JOIN LATERAL (
            SELECT max(l.asignado_at) AS ultima FROM leads l
             WHERE l.tenant_id = ${tenantId} AND l.asignado_a = u.id
          ) ult ON true
         WHERE u.tenant_id = ${tenantId} AND u.activo AND u.rol = 'vendedor'
         ORDER BY ult.ultima ASC NULLS FIRST, u.created_at, u.id
         LIMIT 1`;
      if (siguiente) {
        asignadoA = siguiente.id;
        motivo = 'turno';
      }
    }

    // clock_timestamp y no NOW(): NOW() es la hora de inicio de la transacción,
    // y una que esperó el bloqueo quedaría "antes" que la que asignó primero,
    // descuadrando los turnos.
    const [{ id }] = await tx<{ id: string }[]>`
      INSERT INTO leads (tenant_id, proyecto_id, clave_terreno, nombre, email, telefono, mensaje,
                         asignado_a, asignado_at, origen_hash)
      VALUES (${tenantId}, ${nuevo.proyectoId}, ${nuevo.proyectoId ? nuevo.claveTerreno : null},
              ${nuevo.nombre}, ${nuevo.email}, ${nuevo.telefono}, ${nuevo.mensaje},
              ${asignadoA}, CASE WHEN ${asignadoA}::uuid IS NOT NULL THEN clock_timestamp() END, ${nuevo.origenHash})
      RETURNING id`;
    const lead = (await leadPorId(tx, tenantId, id))!;
    return { tipo: 'ok', lead, motivoAsignacion: motivo };
  });
}

/** Correo del vendedor asignado (para avisarle de un prospecto nuevo). */
export async function getEmailUsuario(tenantId: string, usuarioId: string): Promise<string | null> {
  const rows = await getSql()<{ email: string }[]>`
    SELECT email FROM usuarios WHERE id = ${usuarioId} AND tenant_id = ${tenantId} AND activo`;
  return rows[0]?.email ?? null;
}

/**
 * Bandeja según el rol: el admin ve todos los prospectos de la marca; un
 * vendedor ve los suyos y, solo en modo bolsa, los que nadie ha tomado.
 */
export async function listLeads(params: {
  tenantId: string;
  usuarioId: string;
  esAdmin: boolean;
  limite?: number;
}): Promise<{ reparto: LeadsReparto; leads: Lead[] }> {
  const { tenantId, usuarioId, esAdmin } = params;
  const limite = params.limite ?? 500;
  const sql = getSql();
  const reparto = (await getRepartoLeads(tenantId)) ?? 'manual';
  const rows = await sql<LeadRow[]>`
    SELECT l.id, l.nombre, l.email, l.telefono, l.mensaje, l.estado, l.proyecto_id,
           p.nombre AS proyecto_nombre, l.clave_terreno, l.asignado_a,
           u.nombre AS asignado_nombre, l.asignado_at, l.created_at
      FROM leads l
      LEFT JOIN proyectos p ON p.id = l.proyecto_id
      LEFT JOIN usuarios u ON u.id = l.asignado_a
     WHERE l.tenant_id = ${tenantId}
       AND (${esAdmin}::boolean
            OR l.asignado_a = ${usuarioId}
            OR (l.asignado_a IS NULL AND ${reparto === 'bolsa'}::boolean))
     ORDER BY l.created_at DESC
     LIMIT ${limite}`;
  return { reparto, leads: rows.map(toLead) };
}

export type TomarLeadResultado =
  | { tipo: 'ok'; lead: Lead }
  | { tipo: 'ya_tomado'; responsable: string | null }
  | { tipo: 'no_permitido' }
  | { tipo: 'no_encontrado' };

/**
 * Un vendedor toma un prospecto de la bolsa abierta. Solo gana el primero: el
 * UPDATE exige que siga sin asignar y que la marca esté en modo bolsa.
 */
export async function tomarLead(params: {
  tenantId: string;
  leadId: string;
  usuarioId: string;
}): Promise<TomarLeadResultado> {
  const { tenantId, leadId, usuarioId } = params;
  const sql = getSql();
  const updated = await sql`
    UPDATE leads l SET asignado_a = ${usuarioId}, asignado_at = NOW()
      FROM tenants te
     WHERE te.id = l.tenant_id AND te.leads_reparto = 'bolsa'
       AND l.tenant_id = ${tenantId} AND l.id = ${leadId} AND l.asignado_a IS NULL
    RETURNING l.id`;
  if (updated.length > 0) return { tipo: 'ok', lead: (await leadPorId(sql, tenantId, leadId))! };

  const [actual] = await sql<{ asignado_a: string | null; responsable: string | null; reparto: LeadsReparto }[]>`
    SELECT l.asignado_a, u.nombre AS responsable, te.leads_reparto AS reparto
      FROM leads l
      JOIN tenants te ON te.id = l.tenant_id
      LEFT JOIN usuarios u ON u.id = l.asignado_a
     WHERE l.tenant_id = ${tenantId} AND l.id = ${leadId}`;
  if (!actual) return { tipo: 'no_encontrado' };
  if (actual.asignado_a) {
    // Para un vendedor, un prospecto ajeno fuera de la bolsa no existe.
    return actual.reparto === 'bolsa'
      ? { tipo: 'ya_tomado', responsable: actual.asignado_a === usuarioId ? 'ti' : actual.responsable }
      : { tipo: 'no_encontrado' };
  }
  return { tipo: 'no_permitido' };
}

export type ActualizarLeadResultado =
  | { tipo: 'ok'; lead: Lead }
  | { tipo: 'usuario_invalido' }
  | { tipo: 'no_encontrado' };

/**
 * Cambios de la bandeja. Solo el admin reasigna (a un vendedor o admin activo
 * de su marca, o a nadie para devolverlo a la bolsa). El estado lo cambia el
 * admin o el vendedor asignado. Un prospecto que el usuario no puede tocar se
 * reporta como no encontrado.
 */
export async function actualizarLead(params: {
  tenantId: string;
  leadId: string;
  usuarioId: string;
  esAdmin: boolean;
  estado?: LeadEstado;
  /** undefined = no cambia; null = sin asignar. Solo admin. */
  asignadoA?: string | null;
}): Promise<ActualizarLeadResultado> {
  const { tenantId, leadId, usuarioId, esAdmin, estado, asignadoA } = params;
  if (asignadoA !== undefined && !esAdmin) return { tipo: 'no_encontrado' };

  return getSql().begin(async (tx) => {
    if (asignadoA) {
      const ok = await tx`
        SELECT 1 FROM usuarios
         WHERE id = ${asignadoA} AND tenant_id = ${tenantId} AND activo AND rol IN ('admin', 'vendedor')`;
      if (ok.length === 0) return { tipo: 'usuario_invalido' };
    }
    const cambiaAsignado = asignadoA !== undefined;
    const updated = await tx`
      UPDATE leads SET
        estado = COALESCE(${estado ?? null}::lead_estado, estado),
        asignado_a = CASE WHEN ${cambiaAsignado}::boolean THEN ${asignadoA ?? null}::uuid ELSE asignado_a END,
        asignado_at = CASE
          WHEN NOT ${cambiaAsignado}::boolean THEN asignado_at
          WHEN ${asignadoA ?? null}::uuid IS NULL THEN NULL
          WHEN asignado_a IS DISTINCT FROM ${asignadoA ?? null}::uuid THEN NOW()
          ELSE asignado_at
        END
       WHERE tenant_id = ${tenantId} AND id = ${leadId}
         AND (${esAdmin}::boolean OR asignado_a = ${usuarioId})
      RETURNING id`;
    if (updated.length === 0) return { tipo: 'no_encontrado' };
    return { tipo: 'ok', lead: (await leadPorId(tx, tenantId, leadId))! };
  });
}

/** Solo modo demo: crea el admin de prueba si falta. */
export async function asegurarAdminDemo(
  tenantId: string,
  demo: { nombre: string; email: string },
  passwordHash: string
): Promise<void> {
  await getSql()`
    INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
    VALUES (${tenantId}, ${demo.nombre}, ${demo.email}, ${passwordHash}, 'admin')
    ON CONFLICT (email) DO NOTHING`;
}
