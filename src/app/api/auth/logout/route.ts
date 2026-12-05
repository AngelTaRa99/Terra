import { NextRequest, NextResponse } from 'next/server';
import { clearSession } from '@/lib/auth';
import { getValidSession } from '@/lib/session';
import { revocarSesiones } from '@/lib/db/repo';

/** Cierra la sesión. Con {"todas": true} cierra también las de otros dispositivos. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (body?.todas === true) {
    const session = await getValidSession();
    if (session) await revocarSesiones(session.userId);
  }
  await clearSession();
  return NextResponse.json({ success: true });
}
