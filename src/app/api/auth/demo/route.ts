import { NextRequest, NextResponse } from 'next/server';
import { findUsuarioByEmail } from '@/lib/db';
import { setSession } from '@/lib/auth';
import { DEMO_USERS, isDemoMode } from '@/lib/demo';

/**
 * Inicia sesión con el vendedor demo del tenant indicado, sin que el cliente
 * conozca ninguna contraseña. Responde 404 si el modo demo está apagado.
 */
export async function POST(request: NextRequest) {
  if (!isDemoMode()) {
    return NextResponse.json({ error: 'No encontrado' }, { status: 404 });
  }

  let body: { tenantId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const demo = typeof body.tenantId === 'string' ? DEMO_USERS[body.tenantId] : undefined;
  const user = demo ? findUsuarioByEmail(demo.email) : null;
  if (!user) {
    return NextResponse.json({ error: 'Usuario demo no disponible' }, { status: 404 });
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
