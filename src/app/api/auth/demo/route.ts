import { NextResponse } from 'next/server';
import { findUsuarioByEmail } from '@/lib/db/repo';
import { setSession } from '@/lib/auth';
import { DEMO_USERS, isDemoMode } from '@/lib/demo';
import { getRequestTenant } from '@/lib/tenant/server';

/**
 * Inicia sesión con el vendedor demo del tenant de la petición, sin que el
 * cliente conozca ninguna contraseña. Responde 404 si el modo demo está apagado.
 */
export async function POST() {
  if (!isDemoMode()) {
    return NextResponse.json({ error: 'No encontrado' }, { status: 404 });
  }

  const tenant = await getRequestTenant();
  const demo = tenant ? DEMO_USERS[tenant.id] : undefined;
  const user = demo ? await findUsuarioByEmail(demo.email) : null;
  if (!tenant || !user || user.tenantId !== tenant.id || user.rol !== 'vendedor') {
    return NextResponse.json({ error: 'Usuario demo no disponible' }, { status: 404 });
  }

  const session = {
    userId: user.id,
    nombre: user.nombre,
    email: user.email,
    tenantId: tenant.id,
    rol: 'vendedor' as const,
  };
  await setSession(session);

  const { userId, ...rest } = session;
  return NextResponse.json({ id: userId, ...rest });
}
