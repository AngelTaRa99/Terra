import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hashPassword, setSuperSession, verifyPassword } from '@/lib/auth';
import { cambiarPasswordPropia, getPasswordHash } from '@/lib/db/admin';
import { rateLimitByIp } from '@/lib/rateLimit';
import { sesionSuper } from '@/lib/superAuth';

const Body = z.object({
  actual: z.string().min(1).max(200),
  nueva: z.string().min(10, 'La contraseña nueva debe tener al menos 10 caracteres.').max(200),
});

/** Cambio de contraseña del superadmin: cierra sus otras sesiones y renueva esta. */
export async function POST(request: Request) {
  const session = await sesionSuper();
  if (!session) return NextResponse.json({ error: 'Tu sesión de superadmin expiró. Vuelve a entrar.' }, { status: 401 });
  if (!rateLimitByIp(`superpw:${session.userId}`, 15 * 60 * 1000, 10)) {
    return NextResponse.json({ error: 'Demasiados intentos. Espera unos minutos.' }, { status: 429 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }, { status: 400 });
  const hash = await getPasswordHash(session.userId);
  if (!hash || !verifyPassword(parsed.data.actual, hash)) {
    return NextResponse.json({ error: 'La contraseña actual no es correcta.' }, { status: 400 });
  }
  const sv = await cambiarPasswordPropia(session.userId, hashPassword(parsed.data.nueva));
  if (sv === null) return NextResponse.json({ error: 'Tu sesión de superadmin expiró.' }, { status: 401 });
  await setSuperSession({ ...session, sv });
  return NextResponse.json({ ok: true });
}
