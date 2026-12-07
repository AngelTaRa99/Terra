import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { actualizarLead } from '@/lib/db/leads';
import { getValidSession } from '@/lib/session';
import { LEAD_ESTADOS, LeadEstado } from '@/types/lead';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

const PatchBody = z
  .object({
    estado: z.enum(LEAD_ESTADOS as [LeadEstado, ...LeadEstado[]]).optional(),
    /** Solo admin. null lo devuelve a la bolsa. */
    asignado_a: z.string().uuid().nullable().optional(),
  })
  .refine((b) => b.estado !== undefined || b.asignado_a !== undefined, 'Nada que cambiar');

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getValidSession();
  if (!session) return fail('Tu sesión expiró. Vuelve a entrar.', 401);
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return fail('Prospecto no encontrado', 404);

  const parsed = PatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Datos inválidos', 400);
  const esAdmin = session.rol === 'admin';
  if (parsed.data.asignado_a !== undefined && !esAdmin) {
    return fail('Solo un administrador puede reasignar prospectos.', 403);
  }

  const r = await actualizarLead({
    tenantId: session.tenantId,
    leadId: id,
    usuarioId: session.userId,
    esAdmin,
    estado: parsed.data.estado,
    asignadoA: parsed.data.asignado_a,
  });
  if (r.tipo === 'usuario_invalido') return fail('Ese vendedor no existe o está inactivo.', 400);
  if (r.tipo === 'no_encontrado') return fail('Prospecto no encontrado', 404);
  return NextResponse.json(r.lead);
}
