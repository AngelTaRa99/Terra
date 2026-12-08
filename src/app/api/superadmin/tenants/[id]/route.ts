import { NextResponse } from 'next/server';
import { z } from 'zod';
import { actualizarTenant, getTenantSuper, setTenantActivo } from '@/lib/db/superadmin';
import { MarcaBody, TenantIdSchema } from '@/lib/marcas';
import { requireSuper } from '@/lib/superAuth';

type Ctx = { params: Promise<{ id: string }> };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(_req: Request, { params }: Ctx) {
  const { res } = await requireSuper();
  if (res) return res;
  const { id } = await params;
  const t = TenantIdSchema.safeParse(id).success ? await getTenantSuper(id) : null;
  return t ? NextResponse.json(t) : fail('Marca no encontrada', 404);
}

const Body = z.union([z.object({ activo: z.boolean() }).strict(), MarcaBody]);

/** Edita los datos de la marca, o la suspende/reactiva con {"activo": false|true}. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { res } = await requireSuper();
  if (res) return res;
  const { id } = await params;
  if (!TenantIdSchema.safeParse(id).success) return fail('Marca no encontrada', 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos', 400);
  if ('activo' in parsed.data) {
    return (await setTenantActivo(id, parsed.data.activo)) ? NextResponse.json({ ok: true }) : fail('Marca no encontrada', 404);
  }
  const r = await actualizarTenant(id, parsed.data);
  if (r.tipo === 'no_encontrado') return fail('Marca no encontrada', 404);
  if (r.tipo === 'dominio_ocupado') return fail('Ese dominio ya lo usa otra marca.', 409);
  return NextResponse.json({ ok: true });
}
