import 'server-only';
import { NextResponse } from 'next/server';
import { getSuperSession, SuperSessionPayload } from '@/lib/auth';
import { getSuperadminVigente } from '@/lib/db/superadmin';

/** Sesión de superadmin firmada y vigente en la base (activo, misma versión). */
export async function sesionSuper(): Promise<SuperSessionPayload | null> {
  const s = await getSuperSession();
  if (!s) return null;
  const vigente = await getSuperadminVigente(s.userId, s.sv).catch(() => null);
  return vigente ? { ...s, nombre: vigente.nombre } : null;
}

export async function requireSuper(): Promise<{ session: SuperSessionPayload; res?: never } | { session?: never; res: NextResponse }> {
  const session = await sesionSuper();
  if (!session) return { res: NextResponse.json({ error: 'Tu sesión de superadmin expiró. Vuelve a entrar.' }, { status: 401 }) };
  return { session };
}
