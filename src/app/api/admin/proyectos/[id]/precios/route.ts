import { NextResponse } from 'next/server';
import { z } from 'zod';
import { setPrecios } from '@/lib/db/admin';
import { fail, requireAdmin, Uuid } from '@/lib/adminAuth';
import { PRECIOS_CSV_MAX_FILAS } from '@/lib/preciosCsv';

const Body = z.object({
  filas: z
    .array(z.object({ clave: z.string().trim().min(1).max(50), precio: z.number().finite().min(0).max(1e9) }))
    .min(1)
    .max(PRECIOS_CSV_MAX_FILAS),
});

/** Precio por m² de uno o varios terrenos (edición individual o CSV ya leído). */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const { id } = await params;
  if (!Uuid.safeParse(id).success) return fail('Proyecto no encontrado', 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Precios inválidos', 400);
  const filas = parsed.data.filas.map((f) => ({ clave: f.clave, precio: Math.round(f.precio * 100) / 100 }));
  const r = await setPrecios(session.tenantId, id, filas);
  if (!r) return fail('Proyecto no encontrado', 404);
  return NextResponse.json(r);
}
