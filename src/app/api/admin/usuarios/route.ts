import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hashPassword } from '@/lib/auth';
import { crearUsuario, listUsuariosAdmin } from '@/lib/db/admin';
import { fail, passwordTemporal, requireAdmin } from '@/lib/adminAuth';

export async function GET() {
  const { session, res } = await requireAdmin();
  if (res) return res;
  return NextResponse.json(await listUsuariosAdmin(session.tenantId), { headers: { 'Cache-Control': 'no-store' } });
}

const Body = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre.').max(255),
  email: z.string().trim().toLowerCase().email('El correo no es válido.').max(255),
  rol: z.enum(['vendedor', 'admin']).default('vendedor'),
});

/** Alta de un vendedor o admin de la marca con una contraseña temporal (se muestra una sola vez). */
export async function POST(request: Request) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos', 400);
  const temporal = passwordTemporal();
  const r = await crearUsuario({ tenantId: session.tenantId, ...parsed.data, passwordHash: hashPassword(temporal) });
  if (r.tipo === 'email_ocupado') return fail('Ese correo ya tiene una cuenta en Terra.', 409);
  return NextResponse.json({ id: r.id, passwordTemporal: temporal }, { status: 201 });
}
