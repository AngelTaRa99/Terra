import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hashPassword } from '@/lib/auth';
import { passwordTemporal } from '@/lib/adminAuth';
import { crearUsuario } from '@/lib/db/admin';
import { getTenantSuper } from '@/lib/db/superadmin';
import { TenantIdSchema } from '@/lib/marcas';
import { requireSuper } from '@/lib/superAuth';

const Body = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre.').max(255),
  email: z.string().trim().toLowerCase().email('El correo no es válido.').max(255),
});

/** Crea un admin de la marca con contraseña temporal (se muestra una sola vez). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { res } = await requireSuper();
  if (res) return res;
  const { id } = await params;
  if (!TenantIdSchema.safeParse(id).success || !(await getTenantSuper(id))) {
    return NextResponse.json({ error: 'Marca no encontrada' }, { status: 404 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }, { status: 400 });
  const temporal = passwordTemporal();
  const r = await crearUsuario({ tenantId: id, ...parsed.data, rol: 'admin', passwordHash: hashPassword(temporal) });
  if (r.tipo === 'email_ocupado') return NextResponse.json({ error: 'Ese correo ya tiene una cuenta en Terra.' }, { status: 409 });
  return NextResponse.json({ id: r.id, passwordTemporal: temporal }, { status: 201 });
}
