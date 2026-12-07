import { NextResponse } from 'next/server';
import { z } from 'zod';
import { tomarLead } from '@/lib/db/leads';
import { getValidSession } from '@/lib/session';

const fail = (error: string, status: number, extra?: object) =>
  NextResponse.json({ error, ...extra }, { status });

/** Un vendedor toma un prospecto de la bolsa abierta; solo gana el primero. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getValidSession();
  if (!session) return fail('Tu sesión expiró. Vuelve a entrar.', 401);
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return fail('Prospecto no encontrado', 404);

  const r = await tomarLead({ tenantId: session.tenantId, leadId: id, usuarioId: session.userId });
  if (r.tipo === 'ok') return NextResponse.json(r.lead);
  if (r.tipo === 'ya_tomado') {
    return fail(`Lo tomó ${r.responsable ?? 'otro vendedor'} antes.`, 409, { motivo: 'ya_tomado' });
  }
  if (r.tipo === 'no_permitido') {
    return fail('La bolsa está cerrada: el administrador asigna los prospectos.', 409, {
      motivo: 'bolsa_cerrada',
    });
  }
  return fail('Prospecto no encontrado', 404);
}
