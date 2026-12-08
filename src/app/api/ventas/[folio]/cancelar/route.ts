import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, requireAdmin } from '@/lib/adminAuth';
import { cancelarVenta } from '@/lib/db/ventas';

const Body = z.object({ motivo: z.string().trim().max(500).optional().transform((s) => s || null) });

/** Cancela una venta (solo admin): el terreno vuelve a estar disponible y la venta queda en el historial. */
export async function POST(request: Request, ctx: { params: Promise<{ folio: string }> }) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const folio = Number((await ctx.params).folio);
  if (!Number.isSafeInteger(folio) || folio <= 0) return fail('Venta no encontrada', 404);
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return fail('El motivo es muy largo (máx. 500).', 400);

  const r = await cancelarVenta(session.tenantId, folio, session.userId, parsed.data.motivo);
  if (r.tipo === 'no_encontrada') return fail('Venta no encontrada', 404);
  if (r.tipo === 'ya_cancelada') return fail('Esta venta ya estaba cancelada.', 409);
  return NextResponse.json({ ok: true });
}
