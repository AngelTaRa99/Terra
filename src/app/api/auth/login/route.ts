import { NextRequest, NextResponse } from 'next/server';
import { findUsuarioByEmail } from '@/lib/db';
import { verifyPassword, setSession } from '@/lib/auth';
import { rateLimitByIp } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip') ||
      'unknown';
    if (!rateLimitByIp(ip, 15 * 60 * 1000, 10)) {
      return NextResponse.json(
        { error: 'Demasiados intentos. Intenta de nuevo más tarde.' },
        { status: 429 }
      );
    }
  }

  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const { email, password } = body;

  if (!email || !password) {
    return NextResponse.json({ error: 'Faltan credenciales' }, { status: 400 });
  }

  const user = findUsuarioByEmail(String(email).toLowerCase());
  if (!user || !verifyPassword(String(password), user.passwordHash)) {
    return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
  }

  await setSession({
    userId: user.id,
    nombre: user.nombre,
    email: user.email,
    tenantId: user.tenant_id,
    rol: user.rol,
  });

  return NextResponse.json({
    id: user.id,
    nombre: user.nombre,
    email: user.email,
    tenantId: user.tenant_id,
    rol: user.rol,
  });
}