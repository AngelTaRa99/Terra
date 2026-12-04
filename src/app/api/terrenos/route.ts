import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listProyectosPublicados, updateTerrenoEstado } from '@/lib/db/repo';
import { getSession } from '@/lib/auth';
import { getRequestTenant } from '@/lib/tenant/server';
import { TERRENO_ESTADOS } from '@/types';

/** Inventario público: solo proyectos publicados del tenant del dominio. */
export async function GET() {
  const tenant = await getRequestTenant();
  if (!tenant) {
    return NextResponse.json({ error: 'Tenant no encontrado' }, { status: 404 });
  }
  const proyectos = await listProyectosPublicados(tenant.id);
  return NextResponse.json(proyectos, { headers: { 'Cache-Control': 'no-store' } });
}

const PatchBody = z.object({
  proyecto_id: z.string().uuid(),
  id_terreno: z.string().trim().min(1).max(50),
  estado: z.enum(TERRENO_ESTADOS as [string, ...string[]]),
});

/** Cambio de estado: el tenant sale de la sesión, nunca del cuerpo. */
export async function PATCH(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  // Sesiones anteriores a la migración usaban ids de SQLite: se piden de nuevo.
  if (!z.string().uuid().safeParse(session.userId).success) {
    return NextResponse.json({ error: 'Sesión expirada' }, { status: 401 });
  }
  if (session.rol !== 'vendedor' && session.rol !== 'admin') {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }

  const parsed = PatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  }
  const { proyecto_id, id_terreno, estado } = parsed.data;

  const updated = await updateTerrenoEstado({
    tenantId: session.tenantId,
    proyectoId: proyecto_id,
    clave: id_terreno,
    estado: estado as (typeof TERRENO_ESTADOS)[number],
    usuarioId: session.userId,
  });
  if (!updated) {
    return NextResponse.json({ error: 'Terreno no encontrado' }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
