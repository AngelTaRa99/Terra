import { NextResponse } from 'next/server';
import { z } from 'zod';
import { actualizarProyecto, getProyectoAdmin } from '@/lib/db/admin';
import { fail, requireAdmin, Uuid } from '@/lib/adminAuth';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const { id } = await params;
  const p = Uuid.safeParse(id).success ? await getProyectoAdmin(session.tenantId, id) : null;
  if (!p) return fail('Proyecto no encontrado', 404);
  return NextResponse.json(p, { headers: { 'Cache-Control': 'no-store' } });
}

const Body = z
  .object({
    nombre: z.string().trim().min(2).max(255).optional(),
    publicado: z.boolean().optional(),
  })
  .refine((b) => b.nombre !== undefined || b.publicado !== undefined, 'Nada que cambiar');

/** Renombrar o publicar/ocultar un proyecto. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const { id } = await params;
  if (!Uuid.safeParse(id).success) return fail('Proyecto no encontrado', 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Datos inválidos', 400);
  const ok = await actualizarProyecto(session.tenantId, id, parsed.data);
  if (!ok) return fail('Proyecto no encontrado', 404);
  return NextResponse.json({ ok: true });
}
