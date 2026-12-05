import { NextResponse } from 'next/server';
import { clearSession } from '@/lib/auth';
import { getValidSession } from '@/lib/session';

export async function GET() {
  const session = await getValidSession();
  if (!session) {
    await clearSession();
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  return NextResponse.json({
    id: session.userId,
    nombre: session.nombre,
    email: session.email,
    tenantId: session.tenantId,
    rol: session.rol,
  });
}
