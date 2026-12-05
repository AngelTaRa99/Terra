import 'server-only';
import { getSession, SESSION_ROLES, SessionPayload, SessionRol } from '@/lib/auth';
import { getUsuarioSesion } from '@/lib/db/repo';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Sesión firmada y además vigente en la base: el usuario sigue activo, en el
 * mismo tenant, con un rol permitido y con la misma session_version. Subir
 * session_version (revocarSesiones) cierra todas sus sesiones abiertas.
 */
export async function getValidSession(): Promise<SessionPayload | null> {
  const session = await getSession();
  if (!session || !UUID_RE.test(session.userId)) return null;

  const usuario = await getUsuarioSesion(session.userId);
  if (
    !usuario ||
    usuario.sessionVersion !== session.sv ||
    usuario.tenantId !== session.tenantId ||
    !SESSION_ROLES.includes(usuario.rol as SessionRol)
  ) {
    return null;
  }
  return { ...session, nombre: usuario.nombre, rol: usuario.rol as SessionRol };
}
