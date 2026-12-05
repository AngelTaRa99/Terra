import { NextResponse } from 'next/server';
import { findUsuarioByEmail } from '@/lib/db/repo';
import { setSession } from '@/lib/auth';
import { DEMO_USERS, isDemoMode } from '@/lib/demo';
import { getRequestTenant } from '@/lib/tenant/server';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Inicia sesión con el vendedor demo del tenant de la petición, sin que el
 * cliente conozca ninguna contraseña. Responde 404 si el modo demo está apagado.
 * Los mensajes de error dicen qué configurar: este endpoint solo existe en demo.
 */
export async function POST() {
  if (!isDemoMode()) return fail('No encontrado', 404);

  if (process.env.NODE_ENV === 'production' && !process.env.AUTH_SECRET) {
    return fail('Falta la variable AUTH_SECRET en el servidor.', 500);
  }

  try {
    const tenant = await getRequestTenant();
    if (!tenant) {
      return fail('No se identificó la marca de este dominio. Revisa DEFAULT_TENANT_ID.', 404);
    }
    const demo = DEMO_USERS[tenant.id];
    if (!demo) return fail(`${tenant.nombre} no tiene vendedor demo.`, 404);

    const user = await findUsuarioByEmail(demo.email);
    if (!user || user.tenantId !== tenant.id || user.rol !== 'vendedor') {
      return fail(
        `No existe el vendedor demo ${demo.email}. Corre "npm run db:seed" con NEXT_PUBLIC_DEMO=true.`,
        404
      );
    }

    const session = {
      userId: user.id,
      nombre: user.nombre,
      email: user.email,
      tenantId: tenant.id,
      rol: 'vendedor' as const,
      sv: user.sessionVersion,
    };
    await setSession(session);

    return NextResponse.json({
      id: session.userId,
      nombre: session.nombre,
      email: session.email,
      tenantId: session.tenantId,
      rol: session.rol,
    });
  } catch (err) {
    console.error('[auth/demo]', err);
    return fail('No se pudo consultar la base de datos. Revisa DATABASE_URL y los logs.', 500);
  }
}
