import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { asegurarUsuarioDemo } from '@/lib/db/repo';
import { hashPassword, setSession } from '@/lib/auth';
import { DEMO_USERS, isDemoMode } from '@/lib/demo';
import { getRequestTenant } from '@/lib/tenant/server';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Inicia sesión con el vendedor demo del tenant de la petición, sin que el
 * cliente conozca ninguna contraseña. Responde 404 si el modo demo está apagado.
 * Los mensajes de error dicen qué configurar: este endpoint solo existe en demo.
 * Cuerpo opcional {"n": 1} para entrar como el segundo vendedor demo.
 */
export async function POST(request: NextRequest) {
  if (!isDemoMode()) return fail('No encontrado', 404);

  if (process.env.NODE_ENV === 'production' && !process.env.AUTH_SECRET) {
    return fail('Falta la variable AUTH_SECRET en el servidor.', 500);
  }

  try {
    const tenant = await getRequestTenant();
    if (!tenant) {
      return fail('No se identificó la marca de este dominio. Revisa DEFAULT_TENANT_ID.', 404);
    }
    const body = await request.json().catch(() => null);
    const n = body?.n === 1 ? 1 : 0;
    const demo = DEMO_USERS[tenant.id]?.[n];
    if (!demo) return fail(`${tenant.nombre} no tiene vendedor demo.`, 404);

    const user = await asegurarUsuarioDemo(
      tenant.id,
      demo,
      hashPassword(randomBytes(24).toString('hex'))
    );
    if (!user || user.tenantId !== tenant.id || user.rol !== 'vendedor') {
      return fail(
        `El correo ${demo.email} ya existe y no es un vendedor demo de ${tenant.nombre}.`,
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
