import 'server-only';
import { getSql } from './client';
import { TenantTheme } from '@/types/tenant';
import type { LeadsReparto } from '@/types/lead';

/**
 * Operaciones de /superadmin (dueño de la plataforma). No reciben tenantId de
 * una sesión: actúan sobre cualquier marca, por eso solo se llaman tras
 * validar la sesión de superadmin.
 */

export async function getSuperadminVigente(userId: string, sv: number): Promise<{ nombre: string } | null> {
  const rows = await getSql()<{ nombre: string }[]>`
    SELECT nombre FROM usuarios
     WHERE id = ${userId} AND rol = 'superadmin' AND tenant_id IS NULL AND activo AND session_version = ${sv}`;
  return rows[0] ?? null;
}

export interface TenantResumenSuper {
  id: string;
  nombre: string;
  dominio: string | null;
  activo: boolean;
  createdAt: string;
  proyectos: number;
  terrenos: number;
  usuarios: number;
  prospectos30: number;
}

export async function listTenantsSuper(): Promise<TenantResumenSuper[]> {
  const rows = await getSql()<
    { id: string; nombre: string; dominio: string | null; activo: boolean; created_at: Date; proyectos: number; terrenos: number; usuarios: number; prospectos30: number }[]
  >`
    SELECT t.id, t.nombre, t.dominio, t.activo, t.created_at,
           (SELECT count(*)::int FROM proyectos p WHERE p.tenant_id = t.id) AS proyectos,
           (SELECT count(*)::int FROM terrenos x WHERE x.tenant_id = t.id) AS terrenos,
           (SELECT count(*)::int FROM usuarios u WHERE u.tenant_id = t.id AND u.activo) AS usuarios,
           (SELECT count(*)::int FROM leads l WHERE l.tenant_id = t.id AND l.created_at > NOW() - interval '30 days') AS prospectos30
      FROM tenants t
     ORDER BY t.activo DESC, t.nombre`;
  return rows.map((r) => ({
    id: r.id, nombre: r.nombre, dominio: r.dominio, activo: r.activo, createdAt: r.created_at.toISOString(),
    proyectos: r.proyectos, terrenos: r.terrenos, usuarios: r.usuarios, prospectos30: r.prospectos30,
  }));
}

export interface TenantSuper {
  id: string;
  nombre: string;
  dominio: string | null;
  tema: TenantTheme;
  emailContacto: string;
  whatsapp: string | null;
  visitaTimeoutMin: number;
  leadsReparto: LeadsReparto;
  activo: boolean;
  logoUrl: string | null;
  tieneLogo: boolean;
  logoVersion: number;
  admins: { id: string; nombre: string; email: string; activo: boolean }[];
}

export async function getTenantSuper(id: string): Promise<TenantSuper | null> {
  const sql = getSql();
  const [t] = await sql<
    { id: string; nombre: string; dominio: string | null; tema: TenantTheme; email_contacto: string; whatsapp: string | null; visita_timeout_min: number; leads_reparto: LeadsReparto; activo: boolean; logo_url: string | null; tiene_logo: boolean; logo_version: number }[]
  >`
    SELECT id, nombre, dominio, tema, email_contacto, whatsapp, visita_timeout_min, leads_reparto, activo,
           logo_url, (logo_data IS NOT NULL) AS tiene_logo, logo_version
      FROM tenants WHERE id = ${id}`;
  if (!t) return null;
  const admins = await sql<{ id: string; nombre: string; email: string; activo: boolean }[]>`
    SELECT id, nombre, email, activo FROM usuarios WHERE tenant_id = ${id} AND rol = 'admin' ORDER BY nombre`;
  return {
    id: t.id, nombre: t.nombre, dominio: t.dominio, tema: t.tema, emailContacto: t.email_contacto,
    whatsapp: t.whatsapp, visitaTimeoutMin: t.visita_timeout_min, leadsReparto: t.leads_reparto,
    activo: t.activo, logoUrl: t.logo_url, tieneLogo: t.tiene_logo, logoVersion: t.logo_version, admins,
  };
}

export interface DatosTenant {
  nombre: string;
  dominio: string | null;
  tema: TenantTheme;
  emailContacto: string;
  whatsapp: string | null;
  visitaTimeoutMin: number;
}

const esUnico = (err: unknown, restriccion: string) =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505' &&
  String((err as { constraint_name?: string }).constraint_name ?? '').includes(restriccion);

export async function crearTenant(
  id: string,
  d: DatosTenant
): Promise<{ tipo: 'ok' } | { tipo: 'id_ocupado' } | { tipo: 'dominio_ocupado' }> {
  try {
    const rows = await getSql()`
      INSERT INTO tenants (id, nombre, dominio, tema, email_contacto, whatsapp, visita_timeout_min)
      VALUES (${id}, ${d.nombre}, ${d.dominio}, ${getSql().json(d.tema as unknown as Record<string, string>)},
              ${d.emailContacto}, ${d.whatsapp}, ${d.visitaTimeoutMin})
      ON CONFLICT (id) DO NOTHING
      RETURNING id`;
    return rows.length ? { tipo: 'ok' } : { tipo: 'id_ocupado' };
  } catch (err) {
    if (esUnico(err, 'dominio')) return { tipo: 'dominio_ocupado' };
    throw err;
  }
}

export async function actualizarTenant(
  id: string,
  d: DatosTenant
): Promise<{ tipo: 'ok' } | { tipo: 'no_encontrado' } | { tipo: 'dominio_ocupado' }> {
  try {
    const rows = await getSql()`
      UPDATE tenants SET nombre = ${d.nombre}, dominio = ${d.dominio},
             tema = ${getSql().json(d.tema as unknown as Record<string, string>)},
             email_contacto = ${d.emailContacto}, whatsapp = ${d.whatsapp},
             visita_timeout_min = ${d.visitaTimeoutMin}
       WHERE id = ${id} RETURNING id`;
    return rows.length ? { tipo: 'ok' } : { tipo: 'no_encontrado' };
  } catch (err) {
    if (esUnico(err, 'dominio')) return { tipo: 'dominio_ocupado' };
    throw err;
  }
}

/**
 * Suspende o reactiva una marca. Suspender cierra todas las sesiones de sus
 * usuarios; su sitio deja de responder en cuanto vence la caché del dominio (60 s).
 */
export async function setTenantActivo(id: string, activo: boolean): Promise<boolean> {
  return getSql().begin(async (tx) => {
    const rows = await tx`UPDATE tenants SET activo = ${activo} WHERE id = ${id} RETURNING id`;
    if (rows.length === 0) return false;
    if (!activo) await tx`UPDATE usuarios SET session_version = session_version + 1 WHERE tenant_id = ${id}`;
    return true;
  });
}

/** Guarda o quita el logo subido; cada cambio sube la versión para romper la caché. */
export async function setLogoTenant(id: string, logo: { data: Uint8Array; tipo: string } | null): Promise<number | null> {
  const rows = await getSql()<{ logo_version: number }[]>`
    UPDATE tenants SET logo_data = ${logo ? Buffer.from(logo.data) : null}, logo_tipo = ${logo?.tipo ?? null},
           logo_version = logo_version + 1
     WHERE id = ${id} RETURNING logo_version`;
  return rows[0]?.logo_version ?? null;
}
