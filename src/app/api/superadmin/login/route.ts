import { NextResponse } from 'next/server';
import { z } from 'zod';
import { setSuperSession, verifyPassword } from '@/lib/auth';
import { findUsuarioByEmail } from '@/lib/db/repo';
import { ipDe } from '@/lib/leads';
import { rateLimitByIp } from '@/lib/rateLimit';

const Body = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(200),
});

/** Acceso de superadmin. Funciona en cualquier dominio de la plataforma. */
export async function POST(request: Request) {
  if (!rateLimitByIp(`super:${ipDe(request.headers)}`, 15 * 60 * 1000, 8)) {
    return NextResponse.json({ error: 'Demasiados intentos. Intenta más tarde.' }, { status: 429 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Faltan credenciales' }, { status: 400 });
  const u = await findUsuarioByEmail(parsed.data.email);
  const ok = !!u && verifyPassword(parsed.data.password, u.passwordHash) && u.rol === 'superadmin' && u.tenantId === null;
  if (!ok || !u) return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
  await setSuperSession({ userId: u.id, nombre: u.nombre, email: u.email, rol: 'superadmin', sv: u.sessionVersion });
  return NextResponse.json({ nombre: u.nombre });
}
