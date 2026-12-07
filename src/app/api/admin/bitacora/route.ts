import { NextRequest, NextResponse } from 'next/server';
import { getBitacora } from '@/lib/db/admin';
import { fail, requireAdmin, Uuid } from '@/lib/adminAuth';

/** Bitácora de cambios de estado: ?proyecto=&usuario=&antes=<id>&limite= */
export async function GET(request: NextRequest) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const q = request.nextUrl.searchParams;
  const proyecto = q.get('proyecto') || null;
  const usuario = q.get('usuario') || null;
  const antes = q.get('antes') ? Number(q.get('antes')) : null;
  const limite = q.get('limite') ? Number(q.get('limite')) : 100;
  if ((proyecto && !Uuid.safeParse(proyecto).success) || (usuario && !Uuid.safeParse(usuario).success)) {
    return fail('Filtro inválido', 400);
  }
  if ((antes !== null && !Number.isSafeInteger(antes)) || !Number.isSafeInteger(limite) || limite < 1) {
    return fail('Filtro inválido', 400);
  }
  const eventos = await getBitacora({ tenantId: session.tenantId, proyectoId: proyecto, usuarioId: usuario, antesDe: antes, limite });
  return NextResponse.json(eventos, { headers: { 'Cache-Control': 'no-store' } });
}
