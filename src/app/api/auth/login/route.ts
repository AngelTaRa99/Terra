import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { findUsuarioByEmail } from '@/lib/db/repo';
import { verifyPassword, setSession, SESSION_ROLES, SessionRol } from '@/lib/auth';
import { limitar } from '@/lib/rateLimit';
import { getRequestTenant } from '@/lib/tenant/server';

const LoginBody = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(200),
});

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip') ||
      'unknown';
    if (!(await limitar(`login:${ip}`, 15 * 60 * 1000, 10))) {
      return NextResponse.json(
        { error: 'Demasiados intentos. Intenta de nuevo más tarde.' },
        { status: 429 }
      );
    }
  }

  const parsed = LoginBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Faltan credenciales' }, { status: 400 });
  }
  const { email, password } = parsed.data;

  const tenant = await getRequestTenant();
  const user = await findUsuarioByEmail(email);
  const ok =
    !!user &&
    verifyPassword(password, user.passwordHash) &&
    // Cada vendedor entra solo desde el dominio de su tenant.
    !!tenant &&
    user.tenantId === tenant.id &&
    SESSION_ROLES.includes(user.rol as SessionRol);

  if (!ok || !user || !tenant) {
    return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
  }

  const session = {
    userId: user.id,
    nombre: user.nombre,
    email: user.email,
    tenantId: tenant.id,
    rol: user.rol as SessionRol,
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
}
